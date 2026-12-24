import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PtyInfo } from '../../shared/api/types';
import { HttpError } from '../../shared/api/errors';
import { TerminalScreen } from './TerminalScreen';

const apiMocks = vi.hoisted(() => ({
  listPtys: vi.fn(),
  createPty: vi.fn(),
  deletePty: vi.fn(),
  getPty: vi.fn(),
  updatePty: vi.fn(),
  createPtyConnectToken: vi.fn(),
}));

const connectionMock = vi.hoisted(() => ({
  value: {} as Record<string, unknown>,
}));

const sessionHolder = vi.hoisted(() => ({
  current: null as Record<string, any> | null,
}));

vi.mock('../../shared/api/api', () => ({ api: apiMocks }));

vi.mock('../../shared/state/connection', () => ({
  useConnection: () => connectionMock.value,
}));

vi.mock('./TerminalSession', () => ({
  TerminalSession: (props: Record<string, any>) => {
    sessionHolder.current = props;
    return null;
  },
}));

function makePty(overrides: Partial<PtyInfo> = {}): PtyInfo {
  return {
    id: 'pty_1',
    title: 'Shell',
    command: '/usr/bin/bash',
    args: ['-l'],
    cwd: '/work',
    status: 'running',
    pid: 101,
    ...overrides,
  };
}

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location-probe">{`${location.pathname}${location.search}`}</div>;
}

function renderScreen() {
  return render(
    <MemoryRouter initialEntries={['/terminal']}>
      <Routes>
        <Route path="/terminal" element={<TerminalScreen />} />
        <Route path="/home" element={<LocationProbe />} />
        <Route path="/servers/:id" element={<LocationProbe />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionHolder.current = null;
  connectionMock.value = {
    status: 'online',
    profile: {
      id: 'srv_1',
      name: 'Test Box',
      url: 'http://example.test:4097',
      username: 'opencode',
      createdAt: 1,
    },
    error: null,
    errorDetail: null,
    retryNow: vi.fn(),
  };
  apiMocks.updatePty.mockResolvedValue(makePty());
});

describe('TerminalScreen', () => {
  it('shows loading then an honest empty state, and creates a terminal', async () => {
    const user = userEvent.setup();
    let resolveList!: (value: PtyInfo[]) => void;
    apiMocks.listPtys.mockReturnValue(
      new Promise<PtyInfo[]>((resolve) => {
        resolveList = resolve;
      }),
    );
    const created = makePty({ id: 'pty_new', title: 'Fresh shell' });
    apiMocks.createPty.mockResolvedValue(created);

    renderScreen();
    expect(screen.getByTestId('terminal-screen')).toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Loading terminals…' })).toBeInTheDocument();

    await act(async () => {
      resolveList([]);
    });
    expect(await screen.findByTestId('terminal-empty')).toHaveTextContent('No terminals yet');
    expect(screen.getByTestId('terminal-empty')).toHaveTextContent('Test Box');

    await user.click(screen.getByTestId('terminal-new'));
    await waitFor(() => expect(apiMocks.createPty).toHaveBeenCalledWith({}));
    expect(await screen.findByTestId('terminal-tab-pty_new')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(sessionHolder.current?.pty).toMatchObject({ id: 'pty_new' });
    expect(sessionHolder.current?.baseUrl).toBe('http://example.test:4097');
    expect(screen.getByTestId('terminal-status')).toHaveTextContent('Running');
  });

  it('selects tabs, reflects status updates, and confirms closing a terminal', async () => {
    const user = userEvent.setup();
    const exited = makePty({ id: 'pty_exited', title: 'Old shell', status: 'exited', exitCode: 3 });
    const running = makePty({ id: 'pty_running', title: 'Live shell' });
    apiMocks.listPtys.mockResolvedValue([exited, running]);
    apiMocks.deletePty.mockResolvedValue(undefined);

    renderScreen();
    expect(await screen.findByTestId('terminal-tab-pty_running')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByTestId('terminal-status')).toHaveTextContent('Running');

    await user.click(screen.getByTestId('terminal-tab-pty_exited'));
    expect(screen.getByTestId('terminal-tab-pty_exited')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('terminal-status')).toHaveTextContent('Exited · 3');
    expect(sessionHolder.current?.pty).toMatchObject({ id: 'pty_exited', status: 'exited' });

    act(() => {
      sessionHolder.current?.onPtyUpdate(makePty({ id: 'pty_exited', status: 'exited', exitCode: 9 }));
    });
    expect(screen.getByTestId('terminal-status')).toHaveTextContent('Exited · 9');

    await user.click(screen.getByTestId('terminal-close'));
    expect(await screen.findByTestId('terminal-close-dialog')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByTestId('terminal-close-dialog')).not.toBeInTheDocument());
    expect(apiMocks.deletePty).not.toHaveBeenCalled();

    await user.click(screen.getByTestId('terminal-close'));
    await user.click(await screen.findByTestId('terminal-close-confirm'));
    await waitFor(() => expect(apiMocks.deletePty).toHaveBeenCalledWith('pty_exited'));
    await waitFor(() => expect(screen.queryByTestId('terminal-tab-pty_exited')).not.toBeInTheDocument());
    expect(screen.getByTestId('terminal-tab-pty_running')).toHaveAttribute('aria-selected', 'true');
  });

  it('keeps the close dialog open with an error when deleting fails', async () => {
    const user = userEvent.setup();
    apiMocks.listPtys.mockResolvedValue([makePty()]);
    apiMocks.deletePty.mockRejectedValue(new HttpError(500, 'Server failed to close the shell.'));

    renderScreen();
    await screen.findByTestId('terminal-tab-pty_1');
    await user.click(screen.getByTestId('terminal-close'));
    await user.click(await screen.findByTestId('terminal-close-confirm'));

    expect(await screen.findByTestId('terminal-close-error')).toHaveTextContent(
      'Server failed to close the shell.',
    );
    expect(screen.getByTestId('terminal-close-dialog')).toBeInTheDocument();
    expect(screen.getByTestId('terminal-tab-pty_1')).toBeInTheDocument();
  });

  it('recovers from a load error and reports a failed create', async () => {
    const user = userEvent.setup();
    apiMocks.listPtys
      .mockRejectedValueOnce(new HttpError(500, 'List failed.'))
      .mockResolvedValueOnce([makePty()]);
    apiMocks.createPty.mockRejectedValue(new HttpError(500, 'Could not spawn shell.'));

    renderScreen();
    const error = await screen.findByTestId('terminal-load-error');
    expect(error).toHaveTextContent('List failed.');
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    await screen.findByTestId('terminal-tab-pty_1');

    await user.click(screen.getByTestId('terminal-new'));
    expect(await screen.findByTestId('terminal-action-error')).toHaveTextContent(
      'Could not spawn shell.',
    );
  });

  it('shows offline reasoning with retry and excludes credentials', async () => {
    const retryNow = vi.fn();
    connectionMock.value = {
      status: 'offline',
      profile: connectionMock.value.profile,
      error: 'Connection failed',
      errorDetail: 'Network unreachable',
      retryNow,
    };
    const user = userEvent.setup();
    renderScreen();

    const offline = screen.getByTestId('terminal-offline');
    expect(offline).toHaveTextContent('Can’t reach Test Box.');
    expect(apiMocks.listPtys).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Details' }));
    expect(offline).toHaveTextContent('Network unreachable');

    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(retryNow).toHaveBeenCalledTimes(1);
  });

  it('routes an unauthorized connection to password update', async () => {
    connectionMock.value = {
      status: 'unauthorized',
      profile: connectionMock.value.profile,
      error: 'Password required',
      errorDetail: undefined,
      retryNow: vi.fn(),
    };
    const user = userEvent.setup();
    renderScreen();

    expect(screen.getByTestId('terminal-offline')).toHaveTextContent(
      'Server password changed — reconnect',
    );
    await user.click(screen.getByRole('button', { name: 'Update password' }));
    expect(screen.getByTestId('location-probe')).toHaveTextContent(
      '/servers/srv_1?focus=password',
    );
  });
});
