import { useCallback, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  HttpError,
  IncompatibleServerError,
  UnauthorizedError,
  ValidationError,
  errorDetails,
  toAppError,
} from '../../shared/api/errors';
import type { PairingCandidateOutcome } from '../../shared/api/pairing';
import type { PromptFileAttachment, SessionInfo } from '../../shared/api/types';
import {
  DRAFT_STORAGE_LIMIT_BYTES,
  draftStorageBytes,
  readDraftsRecord,
  sanitizePromptFiles,
  saveStoredSessionDraft,
  type DraftStorageResult,
} from '../../shared/state/drafts';
import { STORAGE_KEYS, storage } from '../../shared/state/storage';
import { basename } from '../../shared/utils/basename';

/** Returns `fallback` when there is no in-app history entry to go back to. */
export function useBack(fallback: string): () => void {
  const navigate = useNavigate();
  return useCallback(() => {
    let idx: unknown;
    try {
      idx = (window.history.state as { idx?: unknown } | null)?.idx;
    } catch {
      idx = undefined;
    }
    if (typeof idx === 'number' && idx > 0) navigate(-1);
    else navigate(fallback);
  }, [fallback, navigate]);
}

/**
 * Accepts only same-app absolute paths (the app guard stores the intended
 * hash path in `next`). Rejects protocol-relative, backslash, scheme,
 * whitespace/control, and loop destinations (welcome / add-server / root).
 */
export function safeInternalPath(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const value = raw.trim();
  if (!value.startsWith('/')) return null;
  if (value.startsWith('//') || value.startsWith('/\\')) return null;
  if (value.includes('\\')) return null;
  if (value.includes('://')) return null;
  if (/[\s\u0000-\u001f\u007f]/.test(value)) return null;
  const pathname = value.split(/[?#]/)[0] ?? '';
  if (!pathname || pathname === '/' || pathname === '/welcome' || pathname === '/servers/new') {
    return null;
  }
  return value;
}

export function safeNextFrom(searchParams: URLSearchParams): string | null {
  return safeInternalPath(searchParams.get('next'));
}

/** Paste-cleaning for the server password field. */
export function cleanPastedPassword(raw: string): string {
  let value = (raw ?? '').trim();
  const prefix = /^server password\s+/i.exec(value);
  if (prefix) value = value.slice(prefix[0].length);
  return value.replace(/\s+/g, '');
}

export interface ManualProbeVerdict {
  message: string;
  details?: string;
  focusPassword?: boolean;
  selectPassword?: boolean;
}

export function manualProbeVerdict(error: unknown, passwordEmpty: boolean): ManualProbeVerdict {
  const app = toAppError(error);
  const details = errorDetails(error);
  if (error instanceof UnauthorizedError || app.kind === 'unauthorized' || app.status === 401) {
    return passwordEmpty
      ? { message: 'This server requires its password.', details, focusPassword: true }
      : {
          message:
            'Password rejected. Copy the current server password from the server output. It changes on every restart unless OPENCODE_PASSWORD is set.',
          details,
          focusPassword: true,
          selectPassword: true,
        };
  }
  if (
    error instanceof IncompatibleServerError ||
    (error instanceof HttpError && (error.status === 404 || error.status === 405))
  ) {
    return { message: "This doesn't look like an OpenCode 2 server.", details };
  }
  if (error instanceof HttpError && error.status === 503) {
    const starting =
      error.code === 'service_starting' || /starting/i.test(error.message);
    return {
      message: starting ? 'Server is starting — retry in a moment.' : app.message,
      details,
    };
  }
  if (error instanceof ValidationError || app.kind === 'validation') {
    return { message: 'Enter a valid http:// or https:// address.', details };
  }
  if (
    app.kind === 'network' ||
    app.kind === 'timeout' ||
    /could not reach|took too long|timed out/i.test(app.message)
  ) {
    return {
      message: 'Could not reach the server. Check the address and that OpenCode is running.',
      details,
    };
  }
  return { message: "Couldn’t connect securely to this server.", details };
}

export function pairingVerdictLabel(outcome: PairingCandidateOutcome): string {
  switch (outcome.verdict) {
    case 'answered':
      return 'Answered';
    case 'password_rejected':
      return 'Wrong password';
    case 'starting':
      return 'Server starting';
    case 'not_opencode':
      return 'Not an OpenCode 2 server';
    case 'needs_cleartext_consent':
      return 'Skipped — unencrypted address needs permission';
    case 'credentials_in_address':
      return 'Remove credentials from the address';
    case 'invalid_address':
      return 'Invalid address';
    case 'unreachable':
    case 'timeout':
    case 'unhealthy':
    case 'probe_failed':
    case 'skipped':
      return outcome.verdict === 'skipped' ? 'Skipped' : "Couldn't reach";
    default:
      return outcome.label;
  }
}

export function sessionProjectLabel(session: SessionInfo): string {
  return basename(session.location?.directory) || '';
}

/**
 * ArrowUp/ArrowDown move focus between session rows only while a session row
 * inside the current list container already has focus.
 */
export function handleSessionListKeyDown(event: KeyboardEvent<HTMLElement>): void {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
  if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
  const target = event.target as HTMLElement | null;
  if (!target) return;
  const source = target.closest<HTMLElement>('[data-session-row]');
  if (!source || !event.currentTarget.contains(source)) return;
  const rows = Array.from(
    event.currentTarget.querySelectorAll<HTMLElement>('[data-session-row]'),
  ).filter((row) => !row.hasAttribute('disabled'));
  if (!rows.length) return;
  const index = rows.indexOf(source);
  if (index === -1) return;
  event.preventDefault();
  const nextIndex =
    event.key === 'ArrowDown'
      ? Math.min(rows.length - 1, index + 1)
      : Math.max(0, index - 1);
  if (nextIndex === index) return;
  const nextRow = rows[nextIndex];
  nextRow.focus();
  if (typeof nextRow.scrollIntoView === 'function') {
    nextRow.scrollIntoView({ block: 'nearest' });
  }
}

export interface StoredNewDraft {
  text: string;
  files: PromptFileAttachment[];
}

const DRAFT_KEY = 'draft:new';

export function loadNewDraft(): StoredNewDraft {
  const entry = readDraftsRecord()[DRAFT_KEY];
  if (!entry || typeof entry !== 'object') return { text: '', files: [] };
  const obj = entry as Record<string, unknown>;
  const text = typeof obj.text === 'string' ? obj.text : '';
  const files = sanitizePromptFiles(obj.files);
  return { text, files };
}

export function saveNewDraft(draft: StoredNewDraft): DraftStorageResult {
  const clean: StoredNewDraft = {
    text: draft.text,
    files: sanitizePromptFiles(draft.files),
  };
  const bytes = draftStorageBytes(clean);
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
    record[DRAFT_KEY] = clean;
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

export function clearNewDraft(): void {
  try {
    const record = readDraftsRecord();
    if (!(DRAFT_KEY in record)) return;
    delete record[DRAFT_KEY];
    storage.writeJson(STORAGE_KEYS.drafts, record);
  } catch {
    // Best-effort; a leftover empty draft is harmless after a successful send.
  }
}

export interface NewDraftTransfer {
  result: DraftStorageResult;
  draft: StoredNewDraft;
}

/** Moves a failed first-prompt draft (text and attachments) into the created session. */
export function transferNewDraftToSession(
  sessionId: string,
  currentDraft?: StoredNewDraft,
): NewDraftTransfer {
  // The in-memory draft is authoritative: an over-limit or failed storage write
  // may have left an older copy under draft:new, and Retry must keep what the
  // person actually sees in the composer.
  const draft: StoredNewDraft = currentDraft
    ? { text: currentDraft.text, files: sanitizePromptFiles(currentDraft.files) }
    : loadNewDraft();
  if (!sessionId) return { result: { ok: true }, draft };
  try {
    let result: DraftStorageResult = { ok: true };
    if (draft.text || draft.files.length) {
      result = saveStoredSessionDraft(sessionId, draft.text, draft.files);
    }
    const record = readDraftsRecord();
    if (DRAFT_KEY in record) {
      delete record[DRAFT_KEY];
      storage.writeJson(STORAGE_KEYS.drafts, record);
    }
    return { result, draft };
  } catch {
    return {
      result: {
        ok: false,
        reason: 'storage-error',
        bytes: draftStorageBytes(draft),
        limitBytes: DRAFT_STORAGE_LIMIT_BYTES,
      },
      draft,
    };
  }
}

export async function readClipboardText(): Promise<string | null> {
  try {
    if (typeof navigator === 'undefined' || !navigator.clipboard?.readText) return null;
    const text = await navigator.clipboard.readText();
    return typeof text === 'string' && text.length ? text : null;
  } catch {
    return null;
  }
}
