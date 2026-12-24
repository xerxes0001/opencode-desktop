import { useState } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, setApiConnection, type SessionInfo } from '../shared/api';
import { updateSettings } from '../shared/state/settings';
import { Composer, Dialog, Menu } from '../shared/ui';
import { AppShortcuts } from './AppShortcuts';

function LocationProbe() {
  const location = useLocation();
  return (
    <div data-testid="route-marker">
      {location.pathname}
      {location.search}
    </div>
  );
}

function makeSession(id: string, title: string): SessionInfo {
  return {
    id,
    projectID: 'project',
    cost: 0,
    tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
    time: { created: 1, updated: 2 },
    title,
    location: { directory: '/root/projects/my-app' },
  };
}

const SESSIONS = [makeSession('ses_alpha', 'Alpha task'), makeSession('ses_beta', 'Beta bug')];
const TEST_CONNECTION = {
  baseUrl: 'http://example.invalid',
  username: 'opencode',
  password: 'test-only-not-a-secret',
};

function ComposerHarness() {
  const [value, setValue] = useState('hello');
  const [sends, setSends] = useState(0);
  return (
    <>
      <Composer
        value={value}
        onChange={setValue}
        onSend={() => setSends((count) => count + 1)}
        inputTestId="shortcut-composer-input"
        sendTestId="shortcut-composer-send"
      />
      <div data-testid="send-count">{sends}</div>
    </>
  );
}

function EscapeHarness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" data-testid="focus-button" onClick={() => setOpen(true)}>
        Focus me
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Overlay">
        <button type="button" data-testid="inside-overlay">
          Inside
        </button>
      </Dialog>
      <AppShortcuts />
    </>
  );
}

function MenuHarness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" data-testid="menu-trigger" onClick={() => setOpen(true)}>
        Open menu
      </button>
      <Menu
        open={open}
        onClose={() => setOpen(false)}
        items={[{ label: 'First item', onSelect: () => undefined }]}
        data-testid="test-menu"
      />
      <AppShortcuts />
    </>
  );
}

beforeEach(() => {
  setApiConnection(TEST_CONNECTION);
  act(() => {
    updateSettings({ sendWithEnter: true });
  });
});

afterEach(() => {
  setApiConnection(null);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('composer send shortcuts', () => {
  it('sends on Enter, keeps Shift+Enter for newlines, and force-sends on Ctrl/Cmd+Enter', () => {
    render(<ComposerHarness />);
    const input = screen.getByTestId('shortcut-composer-input');

    expect(fireEvent.keyDown(input, { key: 'Enter' })).toBe(false);
    expect(screen.getByTestId('send-count')).toHaveTextContent('1');

    expect(fireEvent.keyDown(input, { key: 'Enter', shiftKey: true })).toBe(true);
    expect(screen.getByTestId('send-count')).toHaveTextContent('1');

    act(() => {
      updateSettings({ sendWithEnter: false });
    });
    expect(fireEvent.keyDown(input, { key: 'Enter' })).toBe(true);
    expect(screen.getByTestId('send-count')).toHaveTextContent('1');

    expect(fireEvent.keyDown(input, { key: 'Enter', ctrlKey: true })).toBe(false);
    expect(screen.getByTestId('send-count')).toHaveTextContent('2');

    expect(fireEvent.keyDown(input, { key: 'Enter', metaKey: true })).toBe(false);
    expect(screen.getByTestId('send-count')).toHaveTextContent('3');
  });
});

describe('global shortcuts', () => {
  it('opens the jump dialog from a text field, searches conversations and navigates on selection', async () => {
    const listSessions = vi.spyOn(api, 'listSessions').mockImplementation(async (params) => {
      const search = params?.search?.toLowerCase() ?? '';
      return {
        data: search
          ? SESSIONS.filter((session) => session.title?.toLowerCase().includes(search))
          : SESSIONS,
      };
    });
    render(
      <MemoryRouter initialEntries={['/settings']}>
        <AppShortcuts />
        <LocationProbe />
        <Routes>
          <Route path="/settings" element={<input data-testid="settings-input" defaultValue="x" />} />
          <Route path="/session/:id" element={<div data-testid="session-detail" />} />
        </Routes>
      </MemoryRouter>,
    );

    const settingsInput = screen.getByTestId('settings-input');
    settingsInput.focus();
    fireEvent.keyDown(settingsInput, { key: 'k', ctrlKey: true });

    expect(await screen.findByTestId('jump-session-dialog')).toBeInTheDocument();
    const search = await screen.findByTestId('jump-session-search');
    await waitFor(() => expect(search).toHaveFocus());
    await waitFor(() => expect(listSessions).toHaveBeenCalled());
    expect(await screen.findByTestId('jump-session-ses_alpha')).toHaveTextContent('Alpha task');
    expect(screen.getByTestId('jump-session-ses_beta')).toHaveTextContent('Beta bug');

    fireEvent.change(search, { target: { value: 'Beta' } });
    await waitFor(() =>
      expect(listSessions).toHaveBeenCalledWith(
        expect.objectContaining({ search: 'Beta', limit: 12, order: 'desc', archived: false }),
      ),
    );
    await waitFor(() => expect(screen.queryByTestId('jump-session-ses_alpha')).not.toBeInTheDocument());
    const beta = await screen.findByTestId('jump-session-ses_beta');
    fireEvent.click(beta);

    expect(screen.getByTestId('route-marker')).toHaveTextContent('/session/ses_beta');
    expect(screen.queryByTestId('jump-session-dialog')).not.toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'k', metaKey: true });
    expect(await screen.findByTestId('jump-session-dialog')).toBeInTheDocument();
  });

  it('navigates to conversation search on slash from Home but ignores slash inside a text field', async () => {
    render(
      <MemoryRouter initialEntries={['/home']}>
        <AppShortcuts />
        <LocationProbe />
        <Routes>
          <Route path="/home" element={<input data-testid="home-field" defaultValue="" />} />
          <Route path="/conversations" element={<div data-testid="conversations-route" />} />
        </Routes>
      </MemoryRouter>,
    );
    const field = screen.getByTestId('home-field');
    field.focus();
    fireEvent.keyDown(field, { key: '/' });
    expect(screen.getByTestId('route-marker')).toHaveTextContent('/home');
    expect(field).toHaveFocus();

    field.blur();
    fireEvent.keyDown(document.body, { key: '/' });
    await waitFor(() =>
      expect(screen.getByTestId('route-marker')).toHaveTextContent('/conversations?focus=search'),
    );
  });

  it('closes an open dialog or menu with Escape and otherwise clears focus', async () => {
    render(
      <MemoryRouter>
        <EscapeHarness />
      </MemoryRouter>,
    );
    const button = screen.getByTestId('focus-button');
    button.focus();
    expect(button).toHaveFocus();
    fireEvent.keyDown(button, { key: 'Escape' });
    expect(document.activeElement).toBe(document.body);

    fireEvent.click(button);
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    const closeButton = screen.getByRole('button', { name: 'Close' });
    closeButton.focus();
    fireEvent.keyDown(closeButton, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    cleanup();
    render(
      <MemoryRouter>
        <MenuHarness />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByTestId('menu-trigger'));
    expect(screen.getByTestId('test-menu')).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('menuitem', { name: 'First item' }), { key: 'Escape' });
    expect(screen.queryByTestId('test-menu')).not.toBeInTheDocument();
  });

  it('does not blur the xterm helper textarea on Escape', () => {
    render(
      <MemoryRouter>
        <div className="xterm">
          <textarea data-testid="xterm-helper-textarea" aria-label="Terminal input" />
        </div>
        <AppShortcuts />
      </MemoryRouter>,
    );
    const textarea = screen.getByTestId('xterm-helper-textarea');
    textarea.focus();
    expect(textarea).toHaveFocus();
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    textarea.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(textarea).toHaveFocus();
    const jump = new KeyboardEvent('keydown', {
      key: 'k',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    textarea.dispatchEvent(jump);
    expect(jump.defaultPrevented).toBe(false);
    expect(screen.queryByTestId('jump-session-dialog')).not.toBeInTheDocument();
  });
});
