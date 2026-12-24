import { setApiConnection, type ApiConnection } from '../api/api';
import { emitResync, emitServerEvent } from '../api/events';
import {
  ApiError,
  NetworkError,
  errorDetails,
  isUnauthorized,
  toAppError,
} from '../api/errors';
import { probeInfo, requestJson, requestVoid } from '../api/http';
import { runEventStream } from '../api/sse';
import type { EventEnvelope, ServerInfo, ServerProfile } from '../api/types';
import { normalizeServerUrl } from '../api/url';
import { newId } from '../utils/id';
import { createStore } from './createStore';
import { getSettingsSnapshot, subscribeSettings } from './settings';
import { STORAGE_KEYS, sessionStorage, storage } from './storage';

export type ConnectionStatus = 'idle' | 'connecting' | 'online' | 'offline' | 'unauthorized';

export interface ConnectionState {
  profiles: ServerProfile[];
  activeProfileId: string | null;
  secretIds: string[];
  status: ConnectionStatus;
  serverInfo: ServerInfo | null;
  error: string | null;
  errorDetail: string | null;
  generation: number;
  initialized: boolean;
}

export interface AddProfileInput {
  id?: string;
  name: string;
  url: string;
  username?: string;
  password: string;
  activate?: boolean;
}

export interface UpdateProfilePatch {
  name?: string;
  url?: string;
  username?: string;
}

function sanitizeProfiles(value: unknown): ServerProfile[] {
  if (!Array.isArray(value)) return [];
  const result: ServerProfile[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    if (typeof item.id !== 'string' || typeof item.url !== 'string') continue;
    let url: string;
    try {
      url = normalizeServerUrl(item.url);
    } catch {
      continue;
    }
    const profile: ServerProfile = {
      id: item.id,
      name: typeof item.name === 'string' && item.name.trim() ? item.name.trim() : 'Computer',
      url,
      username:
        typeof item.username === 'string' && item.username.trim() ? item.username.trim() : 'opencode',
      createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
    };
    if (!result.some((existing) => existing.id === profile.id)) result.push(profile);
  }
  return result;
}

function sanitizeSecrets(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object') return {};
  const result: Record<string, string> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (typeof val === 'string') result[key] = val;
  }
  return result;
}

function secretsBackend(rememberPasswords: boolean) {
  return rememberPasswords ? storage : sessionStorage;
}

// Older builds kept the whole password map in localStorage. Move any leftover copy
// into session storage and remove the persistent key on startup.
function migrateLegacySecrets(): void {
  const legacy = storage.getItem(STORAGE_KEYS.secrets);
  if (legacy === null) return;
  sessionStorage.setItem(STORAGE_KEYS.secrets, legacy);
  storage.removeItem(STORAGE_KEYS.secrets);
}

function syncSecretsBackend(rememberPasswords: boolean): void {
  if (rememberPasswords) {
    storage.writeJson(STORAGE_KEYS.secrets, secrets);
    sessionStorage.removeItem(STORAGE_KEYS.secrets);
  } else {
    sessionStorage.writeJson(STORAGE_KEYS.secrets, secrets);
    storage.removeItem(STORAGE_KEYS.secrets);
  }
}

migrateLegacySecrets();
const initialRememberPasswords = getSettingsSnapshot().rememberPasswords;
if (initialRememberPasswords && storage.getItem(STORAGE_KEYS.secrets) === null) {
  const sessionSecrets = sessionStorage.getItem(STORAGE_KEYS.secrets);
  if (sessionSecrets !== null) {
    storage.setItem(STORAGE_KEYS.secrets, sessionSecrets);
    sessionStorage.removeItem(STORAGE_KEYS.secrets);
  }
}

const hydratedProfiles = sanitizeProfiles(storage.readJson<unknown>(STORAGE_KEYS.profiles, []));
let secrets: Record<string, string> = sanitizeSecrets(
  secretsBackend(initialRememberPasswords).readJson<unknown>(STORAGE_KEYS.secrets, {}),
);
let rememberPasswordsPreference = initialRememberPasswords;
const storedActiveId = storage.getItem(STORAGE_KEYS.activeProfileId);
const initialActiveId =
  storedActiveId && hydratedProfiles.some((p) => p.id === storedActiveId)
    ? storedActiveId
    : hydratedProfiles.length > 0
      ? hydratedProfiles[0].id
      : null;

const store = createStore<ConnectionState>({
  profiles: hydratedProfiles,
  activeProfileId: initialActiveId,
  secretIds: Object.keys(secrets),
  status: 'idle',
  serverInfo: null,
  error: null,
  errorDetail: null,
  generation: 0,
  initialized: false,
});

subscribeSettings(() => {
  const rememberPasswords = getSettingsSnapshot().rememberPasswords;
  if (rememberPasswords === rememberPasswordsPreference) return;
  rememberPasswordsPreference = rememberPasswords;
  syncSecretsBackend(rememberPasswords);
});

const RETRY_MS = [1_000, 2_000, 4_000, 8_000, 15_000] as const;

let streamAbort: AbortController | null = null;
let probeAbort: AbortController | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let connectToken = 0;
let retryAttempt = 0;

function activeProfileFromState(state: ConnectionState): ServerProfile | null {
  if (!state.activeProfileId) return null;
  return state.profiles.find((profile) => profile.id === state.activeProfileId) ?? null;
}

export function getActiveProfile(): ServerProfile | null {
  return activeProfileFromState(store.getState());
}

export function getPasswordForProfile(id: string): string | null {
  return Object.prototype.hasOwnProperty.call(secrets, id) ? secrets[id] : null;
}

export function hasPasswordForProfile(id: string): boolean {
  return Object.prototype.hasOwnProperty.call(secrets, id);
}

export function getActiveConnection(): ApiConnection | null {
  const profile = getActiveProfile();
  if (!profile) return null;
  const password = secrets[profile.id] ?? '';
  return { baseUrl: profile.url, username: profile.username, password };
}

function syncApiConnection(): void {
  setApiConnection(getActiveConnection());
}

function persistAll(profiles: ServerProfile[], activeId: string | null, nextSecrets: Record<string, string>): void {
  // Keep this order deterministic; if a write fails, callers roll back in-memory state.
  storage.writeJson(STORAGE_KEYS.profiles, profiles);
  secretsBackend(getSettingsSnapshot().rememberPasswords).writeJson(
    STORAGE_KEYS.secrets,
    nextSecrets,
  );
  if (activeId) storage.setItem(STORAGE_KEYS.activeProfileId, activeId);
  else storage.removeItem(STORAGE_KEYS.activeProfileId);
}

export function cancelConnectionWork(): void {
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
  if (probeAbort) {
    probeAbort.abort();
    probeAbort = null;
  }
  if (streamAbort) {
    streamAbort.abort();
    streamAbort = null;
  }
}

function scheduleRetry(token: number): void {
  if (token !== connectToken) return;
  if (retryTimer) clearTimeout(retryTimer);
  const delay = RETRY_MS[Math.min(retryAttempt, RETRY_MS.length - 1)];
  retryAttempt += 1;
  retryTimer = setTimeout(() => {
    retryTimer = null;
    if (token === connectToken) void startConnection('retry');
  }, delay);
}

function handleStreamEvent(token: number, event: EventEnvelope): void {
  if (token !== connectToken) return;
  if (event.type === 'server.connected') {
    const state = store.getState();
    store.setState({
      status: 'online',
      error: null,
      errorDetail: null,
      generation: state.generation + 1,
    });
    emitServerEvent(event);
    emitResync();
    return;
  }
  emitServerEvent(event);
}

function startEventStreamFor(token: number, connection: ApiConnection): void {
  if (streamAbort) {
    streamAbort.abort();
    streamAbort = null;
  }
  const controller = new AbortController();
  streamAbort = controller;
  void runEventStream({
    connection,
    signal: controller.signal,
    onEvent: (event) => handleStreamEvent(token, event),
    onStatus: (status, error) => {
      if (token !== connectToken) return;
      if (status === 'connected') {
        if (store.getState().status !== 'online') {
          store.setState({ status: 'online', error: null, errorDetail: null });
        }
        return;
      }
      if (status === 'unauthorized') {
        const app = toAppError(error ?? new ApiError('unauthorized', 'Server password rejected.'));
        store.setState({ status: 'unauthorized', error: app.message, errorDetail: errorDetails(app) });
        return;
      }
      const app = toAppError(error ?? new NetworkError('The connection to the server was lost.'));
      store.setState({
        status: 'offline',
        error: app.message,
        errorDetail: errorDetails(error ?? app),
      });
    },
    onParseError: () => {
      // Unknown/malformed SSE frames are ignored; the connection stays alive.
    },
  });
}

async function startConnection(reason: 'initial' | 'retry' | 'switch' | 'manual' = 'switch'): Promise<void> {
  if (!store.getState().initialized) {
    syncApiConnection();
    return;
  }
  cancelConnectionWork();
  const token = ++connectToken;
  const profile = getActiveProfile();
  if (!profile) {
    syncApiConnection();
    store.setState({
      status: 'idle',
      serverInfo: null,
      error: null,
      errorDetail: null,
    });
    return;
  }
  syncApiConnection();
  const connection: ApiConnection = {
    baseUrl: profile.url,
    username: profile.username,
    password: secrets[profile.id] ?? '',
  };

  const current = store.getState();
  if (reason === 'retry' || reason === 'manual') {
    // Keep the offline/retry banner visible while probing; manual retry shows connecting briefly.
    store.setState({
      status: reason === 'manual' ? 'connecting' : current.status === 'unauthorized' ? 'unauthorized' : 'offline',
      error: reason === 'manual' ? null : current.error,
      errorDetail: reason === 'manual' ? null : current.errorDetail,
    });
  } else {
    store.setState({ status: 'connecting', error: null, errorDetail: null });
  }

  const controller = new AbortController();
  probeAbort = controller;
  try {
    const info = await probeInfo(profile.url, profile.username, connection.password, {
      signal: controller.signal,
    });
    if (token !== connectToken) return;
    probeAbort = null;
    retryAttempt = 0;
    store.setState({
      status: 'online',
      serverInfo: info,
      error: null,
      errorDetail: null,
    });
    startEventStreamFor(token, connection);
  } catch (error) {
    if (token !== connectToken) return;
    probeAbort = null;
    if (controller.signal.aborted) return;
    const app = toAppError(error);
    if (isUnauthorized(error) || app.kind === 'unauthorized') {
      store.setState({
        status: 'unauthorized',
        error: app.message,
        errorDetail: errorDetails(error),
      });
      return;
    }
    store.setState({
      status: 'offline',
      error: app.message,
      errorDetail: errorDetails(error),
    });
    if (app.retryable) scheduleRetry(token);
  }
}

/** Starts the connection lifecycle once on app boot. */
export function initConnection(): void {
  if (store.getState().initialized) return;
  store.setState({ initialized: true });
  if (getActiveProfile()) {
    void startConnection('initial');
  } else {
    syncApiConnection();
    store.setState({ status: 'idle', serverInfo: null, error: null, errorDetail: null });
  }
}

export function retryNow(): void {
  if (!store.getState().initialized) return;
  retryAttempt = 0;
  void startConnection('manual');
}

export function setActiveProfile(id: string): void {
  const state = store.getState();
  const profile = state.profiles.find((p) => p.id === id);
  if (!profile) return;
  if (state.activeProfileId === id) {
    if (state.initialized && state.status !== 'online' && state.status !== 'connecting') {
      retryNow();
    }
    return;
  }
  const previousActive = state.activeProfileId;
  try {
    storage.setItem(STORAGE_KEYS.activeProfileId, id);
  } catch (error) {
    throw error;
  }
  store.setState({ activeProfileId: id });
  syncApiConnection();
  if (state.initialized) {
    retryAttempt = 0;
    void startConnection('switch');
  }
  if (!previousActive) syncApiConnection();
}

export function addProfile(input: AddProfileInput): ServerProfile {
  const state = store.getState();
  const url = normalizeServerUrl(input.url);
  const username = input.username?.trim() || 'opencode';
  const name = input.name.trim() || 'Computer';
  const profile: ServerProfile = {
    id: input.id?.trim() || newId(),
    name,
    url,
    username,
    createdAt: Date.now(),
  };
  if (state.profiles.some((p) => p.id === profile.id)) {
    throw new ApiError('validation', 'A server with this id already exists.', { field: 'id' });
  }
  const nextProfiles = [...state.profiles, profile];
  const nextSecrets = { ...secrets, [profile.id]: input.password };
  const activate = input.activate !== false;
  const nextActive = activate ? profile.id : state.activeProfileId;
  try {
    persistAll(nextProfiles, nextActive, nextSecrets);
  } catch (error) {
    throw error;
  }
  secrets = nextSecrets;
  store.setState({
    profiles: nextProfiles,
    activeProfileId: nextActive,
    secretIds: Object.keys(secrets),
  });
  syncApiConnection();
  if (activate && state.initialized) {
    retryAttempt = 0;
    void startConnection('switch');
  }
  return profile;
}

export function updateProfile(
  id: string,
  patch: UpdateProfilePatch,
  newPassword?: string,
): ServerProfile | null {
  const state = store.getState();
  const existing = state.profiles.find((p) => p.id === id);
  if (!existing) return null;
  const nextUrl = patch.url !== undefined ? normalizeServerUrl(patch.url) : existing.url;
  const nextUsername =
    patch.username !== undefined ? patch.username.trim() || 'opencode' : existing.username;
  const nextName = patch.name !== undefined ? patch.name.trim() || 'Computer' : existing.name;
  const updated: ServerProfile = {
    ...existing,
    name: nextName,
    url: nextUrl,
    username: nextUsername,
  };
  const nextProfiles = state.profiles.map((p) => (p.id === id ? updated : p));
  const nextSecrets = newPassword !== undefined ? { ...secrets, [id]: newPassword } : { ...secrets };
  const activeChanged =
    state.activeProfileId === id &&
    (nextUrl !== existing.url ||
      nextUsername !== existing.username ||
      newPassword !== undefined);
  try {
    persistAll(nextProfiles, state.activeProfileId, nextSecrets);
  } catch (error) {
    throw error;
  }
  secrets = nextSecrets;
  store.setState({
    profiles: nextProfiles,
    secretIds: Object.keys(secrets),
  });
  if (state.activeProfileId === id) {
    syncApiConnection();
    if (activeChanged && state.initialized) {
      retryAttempt = 0;
      void startConnection('switch');
    }
  }
  return updated;
}

export function removeProfile(id: string): void {
  const state = store.getState();
  if (!state.profiles.some((p) => p.id === id)) return;
  const nextProfiles = state.profiles.filter((p) => p.id !== id);
  const nextSecrets = { ...secrets };
  delete nextSecrets[id];
  let nextActive = state.activeProfileId;
  if (state.activeProfileId === id) {
    nextActive = nextProfiles[0]?.id ?? null;
  }
  try {
    persistAll(nextProfiles, nextActive, nextSecrets);
  } catch (error) {
    throw error;
  }
  secrets = nextSecrets;
  const activeRemoved = state.activeProfileId !== nextActive || state.activeProfileId === id;
  store.setState({
    profiles: nextProfiles,
    activeProfileId: nextActive,
    secretIds: Object.keys(secrets),
  });
  syncApiConnection();
  if (activeRemoved && state.initialized) {
    if (nextActive) {
      retryAttempt = 0;
      void startConnection('switch');
    } else {
      cancelConnectionWork();
      connectToken += 1;
      store.setState({
        status: 'idle',
        serverInfo: null,
        error: null,
        errorDetail: null,
      });
    }
  }
}

export async function request<T>(
  path: string,
  init: Parameters<typeof requestJson<T>>[2] = {},
): Promise<T> {
  const connection = getActiveConnection();
  if (!connection) throw new NetworkError('No server is connected. Add a server first.');
  return requestJson<T>(connection, path, init);
}

export async function requestEmpty(
  path: string,
  init: Parameters<typeof requestVoid>[2] = {},
): Promise<void> {
  const connection = getActiveConnection();
  if (!connection) throw new NetworkError('No server is connected. Add a server first.');
  return requestVoid(connection, path, init);
}

export function useConnection() {
  const state = store.useStore();
  const profile = activeProfileFromState(state);
  return {
    ...state,
    profile,
    profiles: state.profiles,
    addProfile,
    updateProfile,
    removeProfile,
    setActiveProfile,
    retryNow,
    getPassword: getPasswordForProfile,
    hasPassword: hasPasswordForProfile,
    request,
    requestEmpty,
    startConnection,
  };
}

export function getConnectionSnapshot(): ConnectionState {
  return store.getState();
}
