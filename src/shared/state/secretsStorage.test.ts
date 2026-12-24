import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEYS } from './storage';

async function loadApp() {
  vi.resetModules();
  const settings = await import('./settings');
  const storage = await import('./storage');
  const connection = await import('./connection');
  return { settings, storage, connection };
}

function storedJson(key: string, backend: Storage = localStorage): unknown {
  const raw = backend.getItem(key);
  return raw === null ? null : JSON.parse(raw);
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe('server password storage', () => {
  it('writes secrets to sessionStorage and never localStorage by default', async () => {
    const { settings, connection } = await loadApp();
    expect(settings.getSettingsSnapshot().rememberPasswords).toBe(false);

    const profile = connection.addProfile({
      id: 'srv_default',
      name: 'Default',
      url: 'https://example.test:4321',
      username: 'opencode',
      password: 'fake-default-secret',
      activate: false,
    });

    expect(profile.id).toBe('srv_default');
    expect(connection.getPasswordForProfile(profile.id)).toBe('fake-default-secret');
    expect(localStorage.getItem(STORAGE_KEYS.secrets)).toBeNull();
    expect(storedJson(STORAGE_KEYS.secrets, sessionStorage)).toEqual({
      srv_default: 'fake-default-secret',
    });
    expect(localStorage.getItem(STORAGE_KEYS.profiles)).not.toContain('fake-default-secret');
  });

  it('migrates a pre-existing localStorage secrets key into sessionStorage on startup', async () => {
    localStorage.setItem(
      STORAGE_KEYS.secrets,
      JSON.stringify({ srv_legacy: 'fake-legacy-secret' }),
    );
    localStorage.setItem(
      STORAGE_KEYS.profiles,
      JSON.stringify([
        {
          id: 'srv_legacy',
          name: 'Legacy',
          url: 'https://legacy.test:4321',
          username: 'opencode',
          createdAt: 1,
        },
      ]),
    );

    const { connection, storage } = await loadApp();

    expect(connection.getPasswordForProfile('srv_legacy')).toBe('fake-legacy-secret');
    expect(localStorage.getItem(STORAGE_KEYS.secrets)).toBeNull();
    expect(storage.storage.getItem(STORAGE_KEYS.secrets)).toBeNull();
    expect(storedJson(STORAGE_KEYS.secrets, sessionStorage)).toEqual({
      srv_legacy: 'fake-legacy-secret',
    });
    expect(storedJson(STORAGE_KEYS.secrets, sessionStorage)).toEqual(
      storage.sessionStorage.readJson(STORAGE_KEYS.secrets, null),
    );
  });

  it('persists locally when remember is turned on and removes the local copy when turned off', async () => {
    const { settings, connection } = await loadApp();
    connection.addProfile({
      id: 'srv_session',
      name: 'Session',
      url: 'https://session.test:4321',
      username: 'opencode',
      password: 'fake-session-secret',
      activate: false,
    });
    expect(localStorage.getItem(STORAGE_KEYS.secrets)).toBeNull();
    expect(storedJson(STORAGE_KEYS.secrets, sessionStorage)).toEqual({
      srv_session: 'fake-session-secret',
    });

    settings.updateSettings({ rememberPasswords: true });
    expect(settings.getSettingsSnapshot().rememberPasswords).toBe(true);
    expect(storedJson(STORAGE_KEYS.settings)).toMatchObject({ rememberPasswords: true });
    expect(localStorage.getItem(STORAGE_KEYS.secrets)).not.toBeNull();
    expect(storedJson(STORAGE_KEYS.secrets)).toEqual({ srv_session: 'fake-session-secret' });
    expect(sessionStorage.getItem(STORAGE_KEYS.secrets)).toBeNull();

    connection.addProfile({
      id: 'srv_remembered',
      name: 'Remembered',
      url: 'https://remembered.test:4321',
      username: 'opencode',
      password: 'fake-remembered-secret',
      activate: false,
    });
    expect(storedJson(STORAGE_KEYS.secrets)).toEqual({
      srv_session: 'fake-session-secret',
      srv_remembered: 'fake-remembered-secret',
    });

    settings.updateSettings({ rememberPasswords: false });
    expect(settings.getSettingsSnapshot().rememberPasswords).toBe(false);
    expect(localStorage.getItem(STORAGE_KEYS.secrets)).toBeNull();
    expect(storedJson(STORAGE_KEYS.secrets, sessionStorage)).toEqual({
      srv_session: 'fake-session-secret',
      srv_remembered: 'fake-remembered-secret',
    });
    expect(connection.getPasswordForProfile('srv_session')).toBe('fake-session-secret');
    expect(connection.getPasswordForProfile('srv_remembered')).toBe('fake-remembered-secret');
  });

  it('hydrates and persists from localStorage when remember is enabled at startup', async () => {
    localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify({ rememberPasswords: true }));
    localStorage.setItem(
      STORAGE_KEYS.secrets,
      JSON.stringify({ srv_local: 'fake-local-secret' }),
    );

    const { connection } = await loadApp();
    expect(connection.getPasswordForProfile('srv_local')).toBe('fake-local-secret');
    expect(localStorage.getItem(STORAGE_KEYS.secrets)).not.toBeNull();
    expect(sessionStorage.getItem(STORAGE_KEYS.secrets)).toBeNull();

    connection.addProfile({
      id: 'srv_local_new',
      name: 'Local New',
      url: 'https://local.test:4321',
      username: 'opencode',
      password: 'fake-local-new-secret',
      activate: false,
    });
    expect(storedJson(STORAGE_KEYS.secrets)).toEqual({
      srv_local: 'fake-local-secret',
      srv_local_new: 'fake-local-new-secret',
    });
    expect(sessionStorage.getItem(STORAGE_KEYS.secrets)).toBeNull();
  });
});
