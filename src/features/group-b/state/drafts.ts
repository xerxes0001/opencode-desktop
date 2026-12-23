import type { PromptFileAttachment } from '../../../shared/api/types';
import { STORAGE_KEYS, storage } from '../../../shared/state/storage';

/* ------------------------------------------------------------------ */
/* Per-session composer drafts                                         */
/* ------------------------------------------------------------------ */

/**
 * Drafts live in the shared drafts map as `{ [sessionId]: string }`.
 * Other feature groups (e.g. Group C review comments) may write keys into the
 * same map, so every write reads the current map first and preserves unknown
 * entries.
 */
export function readDrafts(): Record<string, string> {
  const raw = storage.readJson<unknown>(STORAGE_KEYS.drafts, {});
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value === 'string') result[key] = value;
  }
  return result;
}

function writeDrafts(drafts: Record<string, string>): void {
  try {
    storage.writeJson(STORAGE_KEYS.drafts, drafts);
  } catch (error) {
    if (import.meta.env?.DEV) console.warn('[group-b] could not persist draft', error);
  }
}

export function getSessionDraft(sessionId: string): string {
  if (!sessionId) return '';
  return readDrafts()[sessionId] ?? '';
}

export function setSessionDraft(sessionId: string, text: string): void {
  if (!sessionId) return;
  const drafts = readDrafts();
  if (!text) {
    if (!(sessionId in drafts)) return;
    delete drafts[sessionId];
  } else {
    if (drafts[sessionId] === text) return;
    drafts[sessionId] = text;
  }
  writeDrafts(drafts);
}

export function clearSessionDraft(sessionId: string): void {
  if (!sessionId) return;
  const drafts = readDrafts();
  if (!(sessionId in drafts)) return;
  delete drafts[sessionId];
  writeDrafts(drafts);
}

/** Appends restored queued/cancelled text without clobbering an existing draft. */
export function appendSessionDraft(
  sessionId: string,
  text: string,
  currentText?: string,
): string {
  const trimmed = text.trim();
  if (!trimmed) return currentText ?? getSessionDraft(sessionId);
  const existing = currentText ?? getSessionDraft(sessionId);
  const next = existing.trim() ? `${existing.replace(/\s+$/, '')}\n${trimmed}` : trimmed;
  setSessionDraft(sessionId, next);
  return next;
}

/* ------------------------------------------------------------------ */
/* Offline queued sends                                                */
/* ------------------------------------------------------------------ */

export const OFFLINE_QUEUE_STORAGE_KEY = 'ocd.chatOfflineQueue.v1';

export type OfflineQueueStatus = 'queued' | 'failed';

export interface OfflineQueueItem {
  id: string;
  text: string;
  files?: PromptFileAttachment[];
  createdAt: number;
  status: OfflineQueueStatus;
}

type OfflineQueueMap = Record<string, OfflineQueueItem[]>;

function sanitizeFiles(value: unknown): PromptFileAttachment[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const files: PromptFileAttachment[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue;
    const raw = entry as Record<string, unknown>;
    if (typeof raw.uri !== 'string' || !raw.uri) continue;
    const file: PromptFileAttachment = { uri: raw.uri };
    if (typeof raw.name === 'string') file.name = raw.name;
    if (typeof raw.description === 'string') file.description = raw.description;
    if (typeof raw.mention === 'string') file.mention = raw.mention;
    files.push(file);
  }
  return files.length ? files : undefined;
}

function sanitizeQueueItem(raw: unknown): OfflineQueueItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Record<string, unknown>;
  if (typeof value.id !== 'string' || !value.id) return null;
  if (typeof value.text !== 'string') return null;
  const createdAt = typeof value.createdAt === 'number' ? value.createdAt : Date.now();
  const item: OfflineQueueItem = {
    id: value.id,
    text: value.text,
    createdAt,
    status: value.status === 'failed' ? 'failed' : 'queued',
  };
  const files = sanitizeFiles(value.files);
  if (files) item.files = files;
  return item;
}

export function readOfflineQueue(): OfflineQueueMap {
  const raw = storage.readJson<unknown>(OFFLINE_QUEUE_STORAGE_KEY, {});
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: OfflineQueueMap = {};
  for (const [sessionId, list] of Object.entries(raw as Record<string, unknown>)) {
    if (!Array.isArray(list)) continue;
    const items: OfflineQueueItem[] = [];
    for (const entry of list) {
      const item = sanitizeQueueItem(entry);
      if (item) items.push(item);
    }
    if (items.length) result[sessionId] = items;
  }
  return result;
}

function writeOfflineQueue(queue: OfflineQueueMap): void {
  try {
    storage.writeJson(OFFLINE_QUEUE_STORAGE_KEY, queue);
  } catch (error) {
    if (import.meta.env?.DEV) console.warn('[group-b] could not persist offline queue', error);
  }
}

export function getSessionOfflineQueue(sessionId: string): OfflineQueueItem[] {
  if (!sessionId) return [];
  return readOfflineQueue()[sessionId] ?? [];
}

export function addOfflineQueueItem(sessionId: string, item: OfflineQueueItem): OfflineQueueItem[] {
  if (!sessionId) return [];
  const queue = readOfflineQueue();
  const current = queue[sessionId] ?? [];
  if (current.some((existing) => existing.id === item.id)) return current;
  const next = [...current, item];
  queue[sessionId] = next;
  writeOfflineQueue(queue);
  return next;
}

export function updateOfflineQueueItem(
  sessionId: string,
  id: string,
  patch: Partial<Pick<OfflineQueueItem, 'status' | 'text'>>,
): OfflineQueueItem[] {
  if (!sessionId) return [];
  const queue = readOfflineQueue();
  const current = queue[sessionId] ?? [];
  const next = current.map((item) => (item.id === id ? { ...item, ...patch } : item));
  if (next.length) queue[sessionId] = next;
  else delete queue[sessionId];
  writeOfflineQueue(queue);
  return next;
}

export function removeOfflineQueueItem(sessionId: string, id: string): OfflineQueueItem[] {
  if (!sessionId) return [];
  const queue = readOfflineQueue();
  const current = queue[sessionId] ?? [];
  const next = current.filter((item) => item.id !== id);
  if (next.length) queue[sessionId] = next;
  else delete queue[sessionId];
  writeOfflineQueue(queue);
  return next;
}

export function resetFailedOfflineQueueItems(sessionId: string): OfflineQueueItem[] {
  if (!sessionId) return [];
  const queue = readOfflineQueue();
  const current = queue[sessionId] ?? [];
  let changed = false;
  const next = current.map((item) => {
    if (item.status !== 'failed') return item;
    changed = true;
    return { ...item, status: 'queued' as const };
  });
  if (changed) {
    queue[sessionId] = next;
    writeOfflineQueue(queue);
  }
  return next;
}
