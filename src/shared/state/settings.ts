import { createStore } from './createStore';
import { STORAGE_KEYS, storage } from './storage';
import type { ModelRef } from '../api/types';
import { DEFAULT_THEME, isThemeId, type ThemeId } from './themes';

export type ColorMode = 'auto' | 'light' | 'dark';
export type TextSize = 'default' | 'large';
export type { ThemeId };

export interface NotificationSettings {
  finished: boolean;
  questions: boolean;
  longWork: boolean;
  quietHours: boolean;
  quietFrom: string;
  quietTo: string;
}

export interface SettingsState {
  mode: ColorMode;
  theme: ThemeId;
  textSize: TextSize;
  reduceMotion: boolean;
  rememberPasswords: boolean;
  defaultModel: ModelRef | null;
  defaultAgent: string | null;
  showReasoning: boolean;
  sendWithEnter: boolean;
  notifications: NotificationSettings;
}

export type SettingsPatch = Partial<Omit<SettingsState, 'notifications'>> & {
  notifications?: Partial<NotificationSettings>;
};

const DEFAULT_NOTIFICATIONS: NotificationSettings = {
  finished: true,
  questions: true,
  longWork: true,
  quietHours: false,
  quietFrom: '22:00',
  quietTo: '07:00',
};

const DEFAULT_SETTINGS: SettingsState = {
  mode: 'auto',
  theme: DEFAULT_THEME,
  textSize: 'default',
  reduceMotion: false,
  rememberPasswords: false,
  defaultModel: null,
  defaultAgent: null,
  showReasoning: true,
  sendWithEnter: true,
  notifications: DEFAULT_NOTIFICATIONS,
};

function sanitizeModelRef(value: unknown): ModelRef | null {
  if (!value || typeof value !== 'object') return null;
  const obj = value as Record<string, unknown>;
  if (typeof obj.id !== 'string' || !obj.id || typeof obj.providerID !== 'string' || !obj.providerID) {
    return null;
  }
  const ref: ModelRef = { id: obj.id, providerID: obj.providerID };
  if (typeof obj.variant === 'string' && obj.variant) ref.variant = obj.variant;
  return ref;
}

function loadSettings(): SettingsState {
  const raw = storage.readJson<Partial<SettingsState>>(STORAGE_KEYS.settings, {});
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_SETTINGS, notifications: { ...DEFAULT_NOTIFICATIONS } };
  return {
    mode: raw.mode === 'light' || raw.mode === 'dark' || raw.mode === 'auto' ? raw.mode : 'auto',
    theme: isThemeId(raw.theme) ? raw.theme : DEFAULT_THEME,
    textSize: raw.textSize === 'large' ? 'large' : 'default',
    reduceMotion: Boolean(raw.reduceMotion),
    rememberPasswords: raw.rememberPasswords === true,
    defaultModel: sanitizeModelRef(raw.defaultModel),
    defaultAgent: typeof raw.defaultAgent === 'string' && raw.defaultAgent ? raw.defaultAgent : null,
    showReasoning: raw.showReasoning !== false,
    sendWithEnter: raw.sendWithEnter !== false,
    notifications: {
      finished: raw.notifications?.finished !== false,
      questions: raw.notifications?.questions !== false,
      longWork: raw.notifications?.longWork !== false,
      quietHours: Boolean(raw.notifications?.quietHours),
      quietFrom: typeof raw.notifications?.quietFrom === 'string' ? raw.notifications.quietFrom : '22:00',
      quietTo: typeof raw.notifications?.quietTo === 'string' ? raw.notifications.quietTo : '07:00',
    },
  };
}

const initial = loadSettings();
const store = createStore<SettingsState>(initial);

export function resolveMode(mode: ColorMode, prefersLight = false): 'light' | 'dark' {
  if (mode === 'light' || mode === 'dark') return mode;
  return prefersLight ? 'light' : 'dark';
}

function applySettingsToDocument(settings: SettingsState): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  let prefersLight = false;
  try {
    prefersLight =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-color-scheme: light)').matches
        : false;
  } catch {
    prefersLight = false;
  }
  const resolved = resolveMode(settings.mode, prefersLight);
  root.dataset.theme = settings.theme;
  root.dataset.mode = resolved;
  root.dataset.textSize = settings.textSize;
  root.dataset.reduceMotion = settings.reduceMotion ? 'true' : 'false';
  root.style.colorScheme = resolved;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    const ground = getComputedStyle(root).getPropertyValue('--color-ground').trim();
    if (ground) meta.setAttribute('content', ground);
  }
}

function persist(settings: SettingsState): void {
  try {
    storage.writeJson(STORAGE_KEYS.settings, settings);
  } catch (error) {
    if (import.meta.env?.DEV) console.warn('[settings] could not persist settings', error);
  }
}

export function updateSettings(patch: SettingsPatch): void {
  const current = store.getState();
  const next: SettingsState = {
    ...current,
    ...patch,
    notifications: patch.notifications
      ? { ...current.notifications, ...patch.notifications }
      : current.notifications,
  };
  store.setState(next);
  applySettingsToDocument(next);
  persist(next);
}

export function setMode(mode: ColorMode): void {
  updateSettings({ mode });
}

export function setTheme(theme: ThemeId): void {
  if (!isThemeId(theme)) return;
  updateSettings({ theme });
}

export function setTextSize(textSize: TextSize): void {
  updateSettings({ textSize });
}

export function setReduceMotion(reduceMotion: boolean): void {
  updateSettings({ reduceMotion });
}

export function setRememberPasswords(rememberPasswords: boolean): void {
  updateSettings({ rememberPasswords });
}

export function setDefaultModel(defaultModel: ModelRef | null): void {
  updateSettings({ defaultModel });
}

export function setDefaultAgent(defaultAgent: string | null): void {
  updateSettings({ defaultAgent });
}

export function setShowReasoning(showReasoning: boolean): void {
  updateSettings({ showReasoning });
}

export function setSendWithEnter(sendWithEnter: boolean): void {
  updateSettings({ sendWithEnter });
}

export function updateNotifications(patch: Partial<NotificationSettings>): void {
  updateSettings({ notifications: patch });
}

export function getSettingsSnapshot(): SettingsState {
  return store.getState();
}

export function subscribeSettings(listener: () => void): () => void {
  return store.subscribe(listener);
}

export function useSettings(): SettingsState & {
  resolvedMode: 'light' | 'dark';
  updateSettings: typeof updateSettings;
  setMode: typeof setMode;
  setTheme: typeof setTheme;
  setTextSize: typeof setTextSize;
  setReduceMotion: typeof setReduceMotion;
  setRememberPasswords: typeof setRememberPasswords;
  setDefaultModel: typeof setDefaultModel;
  setDefaultAgent: typeof setDefaultAgent;
  setShowReasoning: typeof setShowReasoning;
  setSendWithEnter: typeof setSendWithEnter;
  updateNotifications: typeof updateNotifications;
} {
  const state = store.useStore();
  let resolvedMode: 'light' | 'dark' = state.mode === 'light' ? 'light' : 'dark';
  if (typeof document !== 'undefined') {
    resolvedMode = document.documentElement.dataset.mode === 'light' ? 'light' : 'dark';
  }
  return {
    ...state,
    resolvedMode,
    updateSettings,
    setMode,
    setTheme,
    setTextSize,
    setReduceMotion,
    setRememberPasswords,
    setDefaultModel,
    setDefaultAgent,
    setShowReasoning,
    setSendWithEnter,
    updateNotifications,
  };
}

applySettingsToDocument(initial);

if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
  try {
    const media = window.matchMedia('(prefers-color-scheme: light)');
    const onChange = () => {
      if (store.getState().mode === 'auto') applySettingsToDocument(store.getState());
    };
    if (typeof media.addEventListener === 'function') media.addEventListener('change', onChange);
    else if (typeof media.addListener === 'function') media.addListener(onChange);
  } catch {
    // matchMedia unavailable in some test environments; Auto falls back to dark.
  }
}
