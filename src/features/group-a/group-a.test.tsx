import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, type SessionInfo } from '../../shared/api';
import { HttpError, UnauthorizedError } from '../../shared/api/errors';
import {
  addProfile,
  getConnectionSnapshot,
  removeProfile,
} from '../../shared/state/connection';
import { AppShortcuts } from '../../app/AppShortcuts';
import { AllConversationsScreen } from './AllConversationsScreen';
import { HomeScreen } from './HomeScreen';
import { AddServerScreen } from './ServerEditorScreen';
import { ServersScreen } from './ServersScreen';
import { WelcomeScreen } from './WelcomeScreen';
import {
  cleanPastedPassword,
  manualProbeVerdict,
  pairingVerdictLabel,
  safeInternalPath,
  transferNewDraftToSession,
} from './utils';
import { getSettingsSnapshot, updateSettings } from '../../shared/state/settings';
import { STORAGE_KEYS, storage } from '../../shared/state/storage';

function clearProfiles() {
  for (const p of [...getConnectionSnapshot().profiles]) removeProfile(p.id);
}

function LocationProbe({ label }: { label: string }) {
  const location = useLocation();
  return (
    <div>
      {label}:{location.pathname}
      {location.search}
    </div>
  );
}

function renderRoutes(entries: string[], routes: React.ReactNode) {
  return render(
    <MemoryRouter initialEntries={entries}>
      <Routes>{routes}</Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  clearProfiles();
  updateSettings({ rememberPasswords: false });
});

afterEach(() => {
  clearProfiles();
  updateSettings({ rememberPasswords: false });
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('group-a utils', () => {
  it('accepts only safe internal next paths', () => {
    expect(safeInternalPath('/conversations?focus=search')).toBe('/conversations?focus=search');
    expect(safeInternalPath('/session/ses_1')).toBe('/session/ses_1');
    expect(safeInternalPath('//evil.test/phish')).toBeNull();
    expect(safeInternalPath('/\\evil.test')).toBeNull();
    expect(safeInternalPath('https://evil.test')).toBeNull();
    expect(safeInternalPath('javascript:alert(1)')).toBeNull();
    expect(safeInternalPath('/welcome')).toBeNull();
    expect(safeInternalPath('/servers/new')).toBeNull();
    expect(safeInternalPath('/')).toBeNull();
    expect(safeInternalPath(null)).toBeNull();
  });

  it('cleans pasted passwords (whitespace + server password prefix)', () => {
    expect(cleanPastedPassword('  server password abc123  ')).toBe('abc123');
    expect(cleanPastedPassword(' abc 123 ')).toBe('abc123');
    expect(cleanPastedPassword('Server Password xyz')).toBe('xyz');
  });

  it('maps manual probe verdicts', () => {
    expect(manualProbeVerdict(new UnauthorizedError(), true).message).toBe(
      'This server requires its password.',
    );
    const wrong = manualProbeVerdict(new UnauthorizedError(), false);
    expect(wrong.message).toContain('Password rejected.');
    expect(wrong.selectPassword).toBe(true);
    expect(
      manualProbeVerdict(new HttpError(503, 'Server is starting', { code: 'service_starting' }), false)
        .message,
    ).toBe('Server is starting — retry in a moment.');
    expect(manualProbeVerdict(new HttpError(404, 'nope'), false).message).toBe(
      "This doesn't look like an OpenCode 2 server.",
    );
  });

  it('moves a failed new-conversation draft into the created session key', () => {
    storage.writeJson(STORAGE_KEYS.drafts, {
      'draft:new': { text: 'unsent first prompt', files: [] },
      other: 'keep',
    });
    transferNewDraftToSession('ses_new');
    expect(storage.readJson(STORAGE_KEYS.drafts, {})).toEqual({
      other: 'keep',
      ses_new: 'unsent first prompt',
    });
  });

  it('transfers attachment data with the new draft and reports oversized transfers honestly', () => {
    const dataUri = 'data:text/plain;base64,aGVsbG8=';
    storage.writeJson(STORAGE_KEYS.drafts, {
      'draft:new': { text: 'with file', files: [{ uri: dataUri, name: 'spec.txt', description: 'text/plain' }] },
      other: 'keep',
    });
    localStorage.removeItem(STORAGE_KEYS.draftAttachments);
    const transferred = transferNewDraftToSession('ses_files');
    expect(transferred.result).toEqual({ ok: true });
    expect(transferred.draft.files[0]?.uri).toBe(dataUri);
    expect(storage.readJson(STORAGE_KEYS.drafts, {})).toEqual({
      other: 'keep',
      ses_files: 'with file',
    });
    expect(storage.readJson(STORAGE_KEYS.draftAttachments, {})).toEqual({
      ses_files: [{ uri: dataUri, name: 'spec.txt', description: 'text/plain' }],
    });

    const bigUri = `data:application/octet-stream;base64,${'A'.repeat(1_100_000)}`;
    storage.writeJson(STORAGE_KEYS.drafts, {
      'draft:new': { text: 'too big', files: [{ uri: bigUri, name: 'big.bin' }] },
      other: 'keep',
    });
    localStorage.removeItem(STORAGE_KEYS.draftAttachments);
    const oversized = transferNewDraftToSession('ses_big');
    expect(oversized.result.ok).toBe(false);
    if (oversized.result.ok) throw new Error('expected failure');
    expect(oversized.result.reason).toBe('too-large');
    expect(oversized.draft.files[0]?.uri).toBe(bigUri);
    expect(storage.readJson(STORAGE_KEYS.drafts, {})).toEqual({ other: 'keep' });
    expect(storage.readJson(STORAGE_KEYS.draftAttachments, {})).toEqual({});
  });

  it('labels pairing verdicts per spec', () => {
    const base = { rawUrl: 'x', display: 'x', origin: null, probed: false } as const;
    expect(pairingVerdictLabel({ ...base, verdict: 'answered', label: '' })).toBe('Answered');
    expect(pairingVerdictLabel({ ...base, verdict: 'password_rejected', label: '' })).toBe(
      'Wrong password',
    );
    expect(pairingVerdictLabel({ ...base, verdict: 'starting', label: '' })).toBe('Server starting');
    expect(pairingVerdictLabel({ ...base, verdict: 'needs_cleartext_consent', label: '' })).toBe(
      'Skipped — unencrypted address needs permission',
    );
  });
});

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

function ShortcutLayout() {
  return (
    <>
      <AppShortcuts />
      <Outlet />
    </>
  );
}

describe('session list keyboard navigation', () => {
  it('moves between running and recent rows with arrows and focuses conversation search with slash', async () => {
    addProfile({
      name: 'Keyboard Box',
      url: 'https://example.test:4321',
      username: 'opencode',
      password: 'test-password',
      activate: true,
    });
    const sessions = [
      makeSession('ses_run', 'Running task'),
      makeSession('ses_alpha', 'Alpha task'),
      makeSession('ses_beta', 'Beta task'),
    ];
    vi.spyOn(api, 'listSessions').mockResolvedValue({ data: sessions });
    vi.spyOn(api, 'getActiveSessions').mockResolvedValue({
      ses_run: { type: 'running' },
    });
    vi.spyOn(api, 'listPermissions').mockResolvedValue([]);
    vi.spyOn(api, 'listForms').mockResolvedValue([]);

    renderRoutes(['/home'], (
      <Route element={<ShortcutLayout />}>
        <Route path="/home" element={<HomeScreen />} />
        <Route path="/conversations" element={<AllConversationsScreen />} />
      </Route>
    ));

    const runningRow = await screen.findByTestId('home-session-row-ses_run');
    const alphaRow = await screen.findByTestId('home-session-row-ses_alpha');
    const betaRow = await screen.findByTestId('home-session-row-ses_beta');

    runningRow.focus();
    fireEvent.keyDown(runningRow, { key: 'ArrowDown' });
    expect(alphaRow).toHaveFocus();
    fireEvent.keyDown(alphaRow, { key: 'ArrowDown' });
    expect(betaRow).toHaveFocus();
    fireEvent.keyDown(betaRow, { key: 'ArrowDown' });
    expect(betaRow).toHaveFocus();
    fireEvent.keyDown(betaRow, { key: 'ArrowUp' });
    expect(alphaRow).toHaveFocus();
    fireEvent.keyDown(alphaRow, { key: 'ArrowUp' });
    expect(runningRow).toHaveFocus();

    fireEvent.keyDown(runningRow, { key: '/' });
    const search = await screen.findByTestId('conversations-search');
    await waitFor(() => expect(search).toHaveFocus());

    await waitFor(() =>
      expect(
        document.querySelectorAll('[data-testid="conversations-list"] [data-session-row]').length,
      ).toBe(3),
    );
    const rows = Array.from(
      document.querySelectorAll<HTMLElement>(
        '[data-testid="conversations-list"] [data-session-row]',
      ),
    );
    search.blur();
    rows[0].focus();
    fireEvent.keyDown(rows[0], { key: 'ArrowDown' });
    expect(rows[1]).toHaveFocus();
    fireEvent.keyDown(rows[1], { key: 'ArrowUp' });
    expect(rows[0]).toHaveFocus();

    fireEvent.keyDown(rows[0], { key: '/' });
    await waitFor(() => expect(search).toHaveFocus());
  });

  it('opens Terminal from the Home header', async () => {
    addProfile({
      name: 'Keyboard Box',
      url: 'https://example.test:4321',
      username: 'opencode',
      password: 'test-password',
      activate: true,
    });
    vi.spyOn(api, 'listSessions').mockResolvedValue({ data: [] });
    vi.spyOn(api, 'getActiveSessions').mockResolvedValue({});
    vi.spyOn(api, 'listPermissions').mockResolvedValue([]);
    vi.spyOn(api, 'listForms').mockResolvedValue([]);

    renderRoutes(['/home'], (
      <>
        <Route path="/home" element={<HomeScreen />} />
        <Route path="/terminal" element={<LocationProbe label="at" />} />
      </>
    ));
    expect(screen.getByTestId('home-terminal')).toHaveAttribute('aria-label', 'Terminal');
    fireEvent.click(screen.getByTestId('home-terminal'));
    expect(await screen.findByText('at:/terminal')).toBeTruthy();
  });
});

describe('WelcomeScreen', () => {
  it('shows the computer choice and honest offline notice', async () => {
    renderRoutes(['/welcome'], (
      <>
        <Route path="/welcome" element={<WelcomeScreen />} />
        <Route path="*" element={<LocationProbe label="at" />} />
      </>
    ));
    expect(screen.getByTestId('welcome-question')).toHaveTextContent('Where do you want to work?');
    expect(screen.getByRole('radio')).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(screen.getByTestId('welcome-demo'));
    expect(
      await screen.findByText(
        'Offline preview isn’t included in this desktop build. Connect a server to continue.',
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/add-server/)).toBeNull();
  });

  it('preserves a safe next parameter into Add server', async () => {
    renderRoutes(['/welcome?next=%2Fconversations'], (
      <>
        <Route path="/welcome" element={<WelcomeScreen />} />
        <Route path="/servers/new" element={<LocationProbe label="at" />} />
      </>
    ));
    fireEvent.click(screen.getByTestId('welcome-primary'));
    expect(await screen.findByText('at:/servers/new?next=%2Fconversations')).toBeTruthy();
  });
});

describe('ServersScreen', () => {
  it('shows the empty state with an Add server action', async () => {
    renderRoutes(['/servers'], (
      <>
        <Route path="/servers" element={<ServersScreen />} />
        <Route path="/servers/new" element={<LocationProbe label="at" />} />
      </>
    ));
    expect(screen.getByText('No servers yet')).toBeTruthy();
    fireEvent.click(screen.getByTestId('server-add'));
    expect(await screen.findByText('at:/servers/new')).toBeTruthy();
  });

  it('lists a saved profile as active and navigates home on row tap', async () => {
    const profile = addProfile({
      name: 'Test Box',
      url: 'https://example.test:1234',
      username: 'opencode',
      password: 'test-password',
      activate: true,
    });
    renderRoutes(['/servers'], (
      <>
        <Route path="/servers" element={<ServersScreen />} />
        <Route path="/home" element={<LocationProbe label="at" />} />
      </>
    ));
    const row = await screen.findByTestId(`server-row-${profile.id}`);
    expect(row).toHaveTextContent('Test Box');
    expect(row.textContent).not.toContain('test-password');
    expect(screen.getByText('Active')).toBeTruthy();
    fireEvent.click(row);
    expect(await screen.findByText('at:/home')).toBeTruthy();
  });
});

describe('AddServerScreen manual form', () => {
  it('keeps the password obscured, reveals on eye toggle, and cleans clipboard paste', async () => {
    const readText = vi.fn(async () => '  server password pasted-secret  ');
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { readText },
    });
    renderRoutes(['/servers/new'], <Route path="/servers/new" element={<AddServerScreen />} />);

    fireEvent.click(screen.getByText('Enter address by hand'));
    const password = screen.getByTestId('server-password-field') as HTMLInputElement;
    expect(password.type).toBe('password');
    expect(password.autocomplete).toBe('off');

    fireEvent.click(screen.getByTestId('server-password-paste'));
    await waitFor(() => expect(password.value).toBe('pasted-secret'));
    expect(password.hasAttribute('value')).toBe(false);

    fireEvent.click(screen.getByTestId('server-password-visibility'));
    expect(password.type).toBe('text');
  });

  it('offers an unchecked remember-password checkbox with a browser-storage note', () => {
    renderRoutes(['/servers/new'], <Route path="/servers/new" element={<AddServerScreen />} />);
    fireEvent.click(screen.getByText('Enter address by hand'));

    const checkbox = screen.getByRole('checkbox', {
      name: 'Remember the password on this computer',
    });
    expect(checkbox).not.toBeChecked();
    expect(screen.getByText('Keeps the password in this browser.')).toBeTruthy();

    fireEvent.click(checkbox);
    expect(checkbox).toBeChecked();
    expect(getSettingsSnapshot().rememberPasswords).toBe(true);

    fireEvent.click(checkbox);
    expect(checkbox).not.toBeChecked();
    expect(getSettingsSnapshot().rememberPasswords).toBe(false);
  });

  it('requires cleartext consent for non-loopback http before testing', async () => {
    renderRoutes(['/servers/new'], <Route path="/servers/new" element={<AddServerScreen />} />);
    fireEvent.click(screen.getByText('Enter address by hand'));

    const address = screen.getByTestId('server-address-field') as HTMLInputElement;
    fireEvent.change(address, { target: { value: 'http://192.168.9.9:1234' } });
    expect(screen.getByText('This connection isn’t encrypted.')).toBeTruthy();
    expect(screen.getByTestId('server-cleartext-toggle')).toBeTruthy();

    fireEvent.click(screen.getByText('Test connection'));
    expect(await screen.findByText('Allow the unencrypted connection to continue.')).toBeTruthy();
  });

  it('pairs from a pasted code and saves the probed server', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ version: '2.1.1' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    renderRoutes(['/servers/new'], (
      <>
        <Route path="/servers/new" element={<AddServerScreen />} />
        <Route path="/home" element={<LocationProbe label="at" />} />
      </>
    ));

    fireEvent.click(screen.getByText('Paste code manually'));
    const input = screen.getByTestId('server-pairing-input');
    const code = JSON.stringify({
      urls: ['https://example.test:1234'],
      username: 'opencode',
      password: 'pair-secret',
      hostname: 'testbox',
    });
    fireEvent.change(input, { target: { value: code } });
    fireEvent.click(screen.getByText('Check pairing code'));

    expect(await screen.findByText('Connected to https://example.test:1234')).toBeTruthy();
    // The pairing code (and its password) must not stay visible in the field.
    expect((input as HTMLTextAreaElement).value).toBe('');
    expect(document.body.textContent).not.toContain('pair-secret');

    fireEvent.click(screen.getByTestId('server-save'));
    expect(await screen.findByText('at:/home')).toBeTruthy();
    const saved = getConnectionSnapshot().profiles.find((p) => p.url === 'https://example.test:1234');
    expect(saved?.name).toBe('testbox');
  });

  it('shows an honest pairing parse error without echoing the payload', async () => {
    renderRoutes(['/servers/new'], <Route path="/servers/new" element={<AddServerScreen />} />);
    fireEvent.click(screen.getByText('Paste code manually'));
    const input = screen.getByTestId('server-pairing-input');
    fireEvent.change(input, { target: { value: '{"urls":[]}' } });
    fireEvent.click(screen.getByText('Check pairing code'));
    expect(
      await screen.findByText('This pairing code has no server address. Run the pair command again.'),
    ).toBeTruthy();
  });
});
