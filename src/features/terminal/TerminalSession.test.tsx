import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PtyInfo } from '../../shared/api/types';
import { UnauthorizedError } from '../../shared/api/errors';
import { TerminalSession } from './TerminalSession';

const apiMocks = vi.hoisted(() => ({
  createPtyConnectToken: vi.fn(),
  getPty: vi.fn(),
  updatePty: vi.fn(),
}));

const xtermMock = vi.hoisted(() => {
  const term: Record<string, any> = {
    cols: 100,
    rows: 30,
    options: {} as Record<string, unknown>,
    writes: [] as unknown[],
    dataListeners: [] as Array<(data: string) => void>,
    resizeListeners: [] as Array<() => void>,
  };
  term.loadAddon = vi.fn();
  term.open = vi.fn();
  term.dispose = vi.fn();
  term.write = vi.fn((data: unknown) => {
    term.writes.push(data);
  });
  term.onData = vi.fn((callback: (data: string) => void) => {
    term.dataListeners.push(callback);
    return { dispose: vi.fn() };
  });
  term.onResize = vi.fn((callback: () => void) => {
    term.resizeListeners.push(callback);
    return { dispose: vi.fn() };
  });
  return { term };
});

vi.mock('../../shared/api/api', () => ({ api: apiMocks }));

vi.mock('@xterm/xterm', () => ({
  Terminal: function FakeTerminal() {
    return xtermMock.term;
  },
}));

vi.mock('@xterm/addon-fit', () => ({
  FitAddon: function FakeFitAddon() {
    return { fit: vi.fn() };
  },
}));

vi.mock('./appearance', () => ({
  readTerminalAppearance: () => ({
    theme: {},
    fontFamily: 'monospace',
    fontSize: 13,
    cursorBlink: true,
  }),
}));

class FakeSocket {
  url: string;
  readyState = 0;
  binaryType = '';
  sent: unknown[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: ((event: { code: number; reason: string }) => void) | null = null;

  constructor(url: string) {
    this.url = url;
    socketInstances.push(this);
  }

  send(data: unknown) {
    this.sent.push(data);
  }

  close() {
    this.readyState = 3;
  }

  serverOpen() {
    this.readyState = 1;
    this.onopen?.();
  }

  serverMessage(data: unknown) {
    this.onmessage?.({ data });
  }

  serverClose(code = 1000, reason = '') {
    this.readyState = 3;
    this.onclose?.({ code, reason });
  }
}

let socketInstances: FakeSocket[] = [];

function makePty(overrides: Partial<PtyInfo> = {}): PtyInfo {
  return {
    id: 'pty_1',
    title: 'Shell',
    command: '/usr/bin/bash',
    args: ['-l'],
    cwd: '/work',
    status: 'running',
    pid: 42,
    ...overrides,
  };
}

function metaFrame(cursor: number): ArrayBuffer {
  const json = new TextEncoder().encode(JSON.stringify({ cursor }));
  const bytes = new Uint8Array(json.length + 1);
  bytes[0] = 0;
  bytes.set(json, 1);
  return bytes.buffer;
}

beforeEach(() => {
  vi.clearAllMocks();
  socketInstances = [];
  vi.stubGlobal('WebSocket', FakeSocket);
  xtermMock.term.cols = 100;
  xtermMock.term.rows = 30;
  xtermMock.term.options = {};
  xtermMock.term.writes = [];
  xtermMock.term.dataListeners = [];
  xtermMock.term.resizeListeners = [];
  apiMocks.updatePty.mockResolvedValue(makePty());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('TerminalSession', () => {
  it('connects with a ticket, writes output frames, sends input, and shows exit without losing output', async () => {
    const onPtyUpdate = vi.fn();
    const onPtyGone = vi.fn();
    apiMocks.createPtyConnectToken.mockResolvedValue({ ticket: 'tkt one', expires_in: 60 });
    apiMocks.getPty.mockResolvedValue(makePty({ status: 'exited', exitCode: 4 }));

    render(
      <TerminalSession
        pty={makePty()}
        baseUrl="http://example.test:4097"
        onPtyUpdate={onPtyUpdate}
        onPtyGone={onPtyGone}
      />,
    );
    expect(screen.getByTestId('terminal-connecting')).toBeInTheDocument();
    await waitFor(() => expect(socketInstances).toHaveLength(1));
    const socket = socketInstances[0];
    expect(socket.url).toBe(
      'ws://example.test:4097/api/pty/pty_1/connect?ticket=tkt%20one&cursor=-1',
    );
    expect(socket.binaryType).toBe('arraybuffer');

    act(() => socket.serverOpen());
    expect(screen.queryByTestId('terminal-connecting')).not.toBeInTheDocument();
    expect(screen.getByTestId('terminal-session')).toHaveAttribute('data-phase', 'live');

    act(() => {
      socket.serverMessage(metaFrame(10));
      socket.serverMessage('hi');
      socket.serverMessage(new Uint8Array([65, 66]).buffer);
    });
    expect(xtermMock.term.writes).toEqual(['hi', new Uint8Array([65, 66])]);

    act(() => xtermMock.term.dataListeners.at(-1)?.('ls\r'));
    expect(socket.sent).toEqual(['ls\r']);

    act(() => socket.serverClose(1000, ''));
    expect(await screen.findByTestId('terminal-exited-banner')).toHaveTextContent(
      'Exited · 4. Output is read-only.',
    );
    expect(apiMocks.getPty).toHaveBeenCalledWith('pty_1');
    expect(onPtyUpdate).toHaveBeenCalledWith(expect.objectContaining({ status: 'exited', exitCode: 4 }));
    expect(onPtyGone).not.toHaveBeenCalled();
    expect(screen.getByTestId('terminal-session')).toBeInTheDocument();
    expect(xtermMock.term.writes).toHaveLength(2);
  });

  it('auto-reconnects with the absolute byte cursor after an unexpected close', async () => {
    apiMocks.createPtyConnectToken.mockResolvedValue({ ticket: 'tkt', expires_in: 60 });
    apiMocks.getPty.mockResolvedValue(makePty());

    render(
      <TerminalSession
        pty={makePty()}
        baseUrl="http://example.test:4097"
        onPtyUpdate={vi.fn()}
        onPtyGone={vi.fn()}
      />,
    );
    await waitFor(() => expect(socketInstances).toHaveLength(1));
    act(() => socketInstances[0].serverOpen());
    act(() => {
      socketInstances[0].serverMessage(metaFrame(7));
      socketInstances[0].serverMessage('ok');
    });

    act(() => socketInstances[0].serverClose(1006, 'connection lost'));
    await waitFor(() => expect(apiMocks.getPty).toHaveBeenCalledWith('pty_1'));
    expect(screen.getByTestId('terminal-reconnecting')).toBeInTheDocument();
    await waitFor(() => expect(socketInstances).toHaveLength(2), { timeout: 2500 });
    expect(socketInstances[1].url).toBe(
      'ws://example.test:4097/api/pty/pty_1/connect?ticket=tkt&cursor=9',
    );
    act(() => socketInstances[1].serverOpen());
    expect(screen.getByTestId('terminal-session')).toHaveAttribute('data-phase', 'live');
    expect(xtermMock.term.writes).toEqual(['ok']);
  });

  it('shows a disconnected error with Retry after an unauthorized ticket failure', async () => {
    const user = userEvent.setup();
    apiMocks.createPtyConnectToken
      .mockRejectedValueOnce(new UnauthorizedError('Password rejected.'))
      .mockResolvedValueOnce({ ticket: 'retry-ticket', expires_in: 60 });

    render(
      <TerminalSession
        pty={makePty()}
        baseUrl="http://example.test:4097"
        onPtyUpdate={vi.fn()}
        onPtyGone={vi.fn()}
      />,
    );
    const error = await screen.findByTestId('terminal-error');
    expect(error).toHaveTextContent('Password rejected.');

    await user.click(screen.getByTestId('terminal-retry'));
    await waitFor(() => expect(socketInstances).toHaveLength(1));
    expect(socketInstances[0].url).toContain('ticket=retry-ticket');
    act(() => socketInstances[0].serverOpen());
    expect(screen.queryByTestId('terminal-error')).not.toBeInTheDocument();
    expect(screen.getByTestId('terminal-session')).toHaveAttribute('data-phase', 'live');
  });

  it('renders exited PTYs read-only without connecting', () => {
    render(
      <TerminalSession
        pty={makePty({ status: 'exited', exitCode: 2 })}
        baseUrl="http://example.test:4097"
        onPtyUpdate={vi.fn()}
        onPtyGone={vi.fn()}
      />,
    );
    expect(screen.getByTestId('terminal-exited-state')).toHaveTextContent(
      'Exited · 2. Start a new terminal to run commands again.',
    );
    expect(apiMocks.createPtyConnectToken).not.toHaveBeenCalled();
    expect(xtermMock.term.open).not.toHaveBeenCalled();
  });
});
