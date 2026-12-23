import type { PromptFileAttachment } from '../api/types';
import { STORAGE_KEYS, storage } from './storage';

/**
 * Drafts are capped per conversation so one large attachment cannot consume the
 * whole origin quota (typically ~5 MB) needed by profiles, secrets and settings.
 */
export const DRAFT_STORAGE_LIMIT_BYTES = 2 * 1024 * 1024;
export const DRAFT_STORAGE_LIMIT_LABEL = '2 MB';

export type DraftStorageFailureReason = 'too-large' | 'storage-error';

export interface DraftStorageFailure {
  ok: false;
  reason: DraftStorageFailureReason;
  bytes: number;
  limitBytes: number;
}

export type DraftStorageResult = { ok: true } | DraftStorageFailure;

export interface StoredDraftPayload {
  text: string;
  files: PromptFileAttachment[];
}

export function isDraftStorageFailure(
  result: DraftStorageResult,
): result is DraftStorageFailure {
  return result.ok === false;
}

/** Serialized UTF-16 size, matching how browsers account for localStorage. */
export function draftStorageBytes(value: unknown): number {
  try {
    return (JSON.stringify(value) ?? '').length * 2;
  } catch {
    return 0;
  }
}

export function formatDraftBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1).replace(/\.0$/, '')} MB`;
  }
  if (bytes >= 1024) return `${Math.ceil(bytes / 1024)} KB`;
  return `${bytes} bytes`;
}

export function draftStorageNotice(result: DraftStorageFailure): {
  title: string;
  message: string;
} {
  if (result.reason === 'too-large') {
    return {
      title: `Draft not saved — over the ${DRAFT_STORAGE_LIMIT_LABEL} limit`,
      message: `This draft and its attachments are ${formatDraftBytes(result.bytes)}. Drafts are limited to ${DRAFT_STORAGE_LIMIT_LABEL} per conversation so browser storage stays available for servers, settings and other data. Your draft stays here, but it won’t survive a reload.`,
    };
  }
  return {
    title: 'Couldn’t save this draft',
    message:
      'Browser storage is full or unavailable. Your draft stays here, but it may be lost if you reload or leave.',
  };
}

export function sanitizePromptFiles(value: unknown): PromptFileAttachment[] {
  if (!Array.isArray(value)) return [];
  const files: PromptFileAttachment[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue;
    const raw = entry as Record<string, unknown>;
    if (typeof raw.uri !== 'string' || !raw.uri) continue;
    const file = { ...raw, uri: raw.uri } as PromptFileAttachment;
    files.push(file);
  }
  return files;
}

export function readDraftsRecord(): Record<string, unknown> {
  const raw = storage.readJson<unknown>(STORAGE_KEYS.drafts, {});
  return raw && typeof raw === 'object' && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : {};
}

export function readAttachmentsRecord(): Record<string, PromptFileAttachment[]> {
  const raw = storage.readJson<unknown>(STORAGE_KEYS.draftAttachments, {});
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, PromptFileAttachment[]> = {};
  for (const [sessionId, value] of Object.entries(raw as Record<string, unknown>)) {
    const files = sanitizePromptFiles(value);
    if (files.length) result[sessionId] = files;
  }
  return result;
}

export function readStringDrafts(): Record<string, string> {
  const raw = readDraftsRecord();
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === 'string') result[key] = value;
  }
  return result;
}

export function getStoredSessionDraft(sessionId: string): string {
  if (!sessionId) return '';
  const raw = readDraftsRecord();
  const value = raw[sessionId];
  return typeof value === 'string' ? value : '';
}

export function getStoredSessionAttachments(sessionId: string): PromptFileAttachment[] {
  if (!sessionId) return [];
  return readAttachmentsRecord()[sessionId] ?? [];
}

export function setStoredSessionDraftText(
  sessionId: string,
  text: string,
): DraftStorageResult {
  if (!sessionId) return { ok: true };
  const bytes = draftStorageBytes({ text, files: [] });
  if (bytes > DRAFT_STORAGE_LIMIT_BYTES) {
    return {
      ok: false,
      reason: 'too-large',
      bytes,
      limitBytes: DRAFT_STORAGE_LIMIT_BYTES,
    };
  }
  try {
    const record = readDraftsRecord();
    if (!text) {
      if (!(sessionId in record)) return { ok: true };
      delete record[sessionId];
    } else {
      if (record[sessionId] === text) return { ok: true };
      record[sessionId] = text;
    }
    storage.writeJson(STORAGE_KEYS.drafts, record);
    return { ok: true };
  } catch {
    return {
      ok: false,
      reason: 'storage-error',
      bytes,
      limitBytes: DRAFT_STORAGE_LIMIT_BYTES,
    };
  }
}

export function saveStoredSessionDraft(
  sessionId: string,
  text: string,
  files: PromptFileAttachment[],
): DraftStorageResult {
  if (!sessionId) return { ok: true };
  const cleanFiles = sanitizePromptFiles(files);
  const bytes = draftStorageBytes({ text, files: cleanFiles });
  if (bytes > DRAFT_STORAGE_LIMIT_BYTES) {
    return {
      ok: false,
      reason: 'too-large',
      bytes,
      limitBytes: DRAFT_STORAGE_LIMIT_BYTES,
    };
  }

  const previousDrafts = storage.getItem(STORAGE_KEYS.drafts);
  const previousAttachments = storage.getItem(STORAGE_KEYS.draftAttachments);
  try {
    const drafts = readDraftsRecord();
    if (text) drafts[sessionId] = text;
    else delete drafts[sessionId];

    const attachments = readAttachmentsRecord();
    if (cleanFiles.length) attachments[sessionId] = cleanFiles;
    else delete attachments[sessionId];

    storage.writeJson(STORAGE_KEYS.drafts, drafts);
    storage.writeJson(STORAGE_KEYS.draftAttachments, attachments);
    return { ok: true };
  } catch {
    try {
      if (previousDrafts === null) storage.removeItem(STORAGE_KEYS.drafts);
      else storage.setItem(STORAGE_KEYS.drafts, previousDrafts);
    } catch {
      // Best-effort rollback; the failure notice tells the user persistence failed.
    }
    try {
      if (previousAttachments === null) storage.removeItem(STORAGE_KEYS.draftAttachments);
      else storage.setItem(STORAGE_KEYS.draftAttachments, previousAttachments);
    } catch {
      // Best-effort rollback.
    }
    return {
      ok: false,
      reason: 'storage-error',
      bytes,
      limitBytes: DRAFT_STORAGE_LIMIT_BYTES,
    };
  }
}

export function clearStoredSessionDraft(sessionId: string): void {
  if (!sessionId) return;
  try {
    const drafts = readDraftsRecord();
    const attachments = readAttachmentsRecord();
    const hadDraft = sessionId in drafts;
    const hadAttachments = sessionId in attachments;
    if (!hadDraft && !hadAttachments) return;
    delete drafts[sessionId];
    delete attachments[sessionId];
    storage.writeJson(STORAGE_KEYS.drafts, drafts);
    storage.writeJson(STORAGE_KEYS.draftAttachments, attachments);
  } catch {
    // Clearing is best-effort; the next successful save/clear reconciles storage.
  }
}
