import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DRAFT_STORAGE_LIMIT_BYTES,
  clearStoredSessionDraft,
  draftStorageNotice,
  getStoredSessionAttachments,
  getStoredSessionDraft,
  saveStoredSessionDraft,
} from './drafts';
import { STORAGE_KEYS, storage } from './storage';

const DATA_URI = 'data:text/plain;base64,aGVsbG8gd29ybGQ=';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('shared draft storage', () => {
  it('persists text and attachment data per session while preserving unknown draft entries', () => {
    storage.writeJson(STORAGE_KEYS.drafts, {
      'draft:new': { text: 'new draft', files: [] },
      'review:comment': 'keep review entry',
      other: 'keep me',
    });

    const files = [
      {
        uri: DATA_URI,
        name: 'hello.txt',
        description: 'text/plain',
        mention: '@hello.txt',
        extra: { retained: true },
      },
    ];
    expect(saveStoredSessionDraft('ses_1', 'draft text', files)).toEqual({ ok: true });
    expect(getStoredSessionDraft('ses_1')).toBe('draft text');
    expect(getStoredSessionAttachments('ses_1')).toEqual(files);

    expect(storage.readJson(STORAGE_KEYS.drafts, {})).toEqual({
      'draft:new': { text: 'new draft', files: [] },
      'review:comment': 'keep review entry',
      other: 'keep me',
      ses_1: 'draft text',
    });
    expect(storage.readJson(STORAGE_KEYS.draftAttachments, {})).toEqual({
      ses_1: files,
    });

    // Editing another session leaves the first session's attachment data intact.
    expect(saveStoredSessionDraft('ses_2', 'second', [])).toEqual({ ok: true });
    expect(getStoredSessionAttachments('ses_1')).toEqual(files);
    expect(getStoredSessionDraft('ses_2')).toBe('second');

    clearStoredSessionDraft('ses_1');
    expect(getStoredSessionDraft('ses_1')).toBe('');
    expect(getStoredSessionAttachments('ses_1')).toEqual([]);
    expect(storage.readJson(STORAGE_KEYS.drafts, {})).toEqual({
      'draft:new': { text: 'new draft', files: [] },
      'review:comment': 'keep review entry',
      other: 'keep me',
      ses_2: 'second',
    });
    expect(storage.readJson(STORAGE_KEYS.draftAttachments, {})).toEqual({});
  });

  it('refuses drafts over the 2 MB budget without dropping the previous saved copy', () => {
    expect(saveStoredSessionDraft('ses_budget', 'small', [])).toEqual({ ok: true });
    const huge = [
      {
        uri: `data:application/octet-stream;base64,${'A'.repeat(1_100_000)}`,
        name: 'huge.bin',
      },
    ];
    const result = saveStoredSessionDraft('ses_budget', 'still here', huge);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected failure');
    expect(result.reason).toBe('too-large');
    expect(result.bytes).toBeGreaterThan(DRAFT_STORAGE_LIMIT_BYTES);
    expect(result.limitBytes).toBe(DRAFT_STORAGE_LIMIT_BYTES);

    // The previous persisted draft is untouched; the in-memory draft warning explains why.
    expect(getStoredSessionDraft('ses_budget')).toBe('small');
    expect(getStoredSessionAttachments('ses_budget')).toEqual([]);
    const notice = draftStorageNotice(result);
    expect(notice.title).toContain('2 MB');
    expect(notice.message).toContain('2 MB');
    expect(notice.message).toMatch(/stays here/);
  });

  it('reports storage write failures and rolls back so callers can warn visibly', () => {
    expect(saveStoredSessionDraft('ses_error', 'old', [])).toEqual({ ok: true });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('QuotaExceededError');
    });
    const result = saveStoredSessionDraft('ses_error', 'new text', [
      { uri: DATA_URI, name: 'note.txt' },
    ]);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected failure');
    expect(result.reason).toBe('storage-error');
    expect(draftStorageNotice(result).title).toBe('Couldn’t save this draft');
    vi.restoreAllMocks();
    expect(getStoredSessionDraft('ses_error')).toBe('old');
  });
});
