import { StorageError } from '../api/errors';

export const STORAGE_KEYS = {
  profiles: 'ocd.profiles.v1',
  activeProfileId: 'ocd.activeProfileId.v1',
  secrets: 'ocd.secrets.v1',
  settings: 'ocd.settings.v1',
  drafts: 'ocd.drafts.v1',
  draftAttachments: 'ocd.draftAttachments.v1',
  reviewComments: 'ocd.reviewComments.v1',
  reviewViewed: 'ocd.reviewViewed.v1',
  reviewGuided: 'ocd.reviewGuided.v1',
  reviewDiffMode: 'ocd.reviewDiffMode.v1',
  lastProject: 'ocd.lastProject.v1',
  notificationsRead: 'ocd.notificationsRead.v1',
} as const;

const memory = new Map<string, string>();

function browserStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export const storage = {
  getItem(key: string): string | null {
    try {
      const backend = browserStorage();
      const value = backend ? backend.getItem(key) : null;
      return value ?? memory.get(key) ?? null;
    } catch {
      return memory.get(key) ?? null;
    }
  },

  setItem(key: string, value: string): void {
    try {
      const backend = browserStorage();
      if (backend) {
        backend.setItem(key, value);
      } else {
        memory.set(key, value);
      }
    } catch (error) {
      // Keep a best-effort in-memory copy only when a storage backend exists but refuses writes?
      // No: callers need to know persistence failed, so surface StorageError instead of pretending.
      const detail = error instanceof Error ? error.message : String(error);
      throw new StorageError("Couldn't save this on this computer.", detail);
    }
  },

  removeItem(key: string): void {
    try {
      const backend = browserStorage();
      if (backend) backend.removeItem(key);
      memory.delete(key);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new StorageError("Couldn't update saved data on this computer.", detail);
    }
  },

  readJson<T>(key: string, fallback: T): T {
    const raw = this.getItem(key);
    if (!raw) return fallback;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  },

  writeJson(key: string, value: unknown): void {
    this.setItem(key, JSON.stringify(value));
  },

  remove(key: string): void {
    this.removeItem(key);
  },
};
