import { beforeEach, describe, expect, it } from 'vitest';
import { STORAGE_KEYS, storage } from '../../../shared/state/storage';
import {
  addOfflineQueueItem,
  clearSessionDraft,
  getSessionDraft,
  getSessionOfflineQueue,
  readDrafts,
  removeOfflineQueueItem,
  resetFailedOfflineQueueItems,
  setSessionDraft,
  updateOfflineQueueItem,
} from './drafts';
import {
  applyLiveEvent,
  buildTranscriptItems,
  createLiveProjection,
  eventMatchesSession,
  normalizePromptFiles,
} from './projection';

beforeEach(() => {
  localStorage.clear();
});

describe('conversation drafts', () => {
  it('persists per-session drafts and preserves unrelated draft keys', () => {
    storage.writeJson(STORAGE_KEYS.drafts, { 'draft:new': 'keep me' });
    setSessionDraft('ses_1', 'hello');
    setSessionDraft('ses_2', 'world');
    expect(getSessionDraft('ses_1')).toBe('hello');
    expect(getSessionDraft('missing')).toBe('');
    expect(readDrafts()).toEqual({
      'draft:new': 'keep me',
      ses_1: 'hello',
      ses_2: 'world',
    });

    setSessionDraft('ses_1', 'changed');
    expect(getSessionDraft('ses_1')).toBe('changed');
    clearSessionDraft('ses_1');
    expect(getSessionDraft('ses_1')).toBe('');
    expect(readDrafts()['draft:new']).toBe('keep me');
  });
});

describe('offline prompt queue', () => {
  it('adds, fails, resets and removes local queue items', () => {
    const item = { id: 'p1', text: 'queued prompt', createdAt: 1, status: 'queued' as const };
    addOfflineQueueItem('ses_1', item);
    addOfflineQueueItem('ses_1', item);
    expect(getSessionOfflineQueue('ses_1')).toHaveLength(1);

    updateOfflineQueueItem('ses_1', 'p1', { status: 'failed' });
    expect(getSessionOfflineQueue('ses_1')[0].status).toBe('failed');

    const reset = resetFailedOfflineQueueItems('ses_1');
    expect(reset[0].status).toBe('queued');

    const remaining = removeOfflineQueueItem('ses_1', 'p1');
    expect(remaining).toEqual([]);
    expect(getSessionOfflineQueue('ses_1')).toEqual([]);
  });
});

describe('live transcript projection', () => {
  const baseData = { sessionID: 'ses_1' };

  it('streams text deltas and merges the authoritative step end', () => {
    let live = createLiveProjection();
    live = applyLiveEvent(live, {
      type: 'session.text.delta',
      created: 1000,
      data: { ...baseData, assistantMessageID: 'msg_a', ordinal: 0, delta: 'Hel' },
    });
    live = applyLiveEvent(live, {
      type: 'session.text.delta',
      created: 1001,
      data: { ...baseData, assistantMessageID: 'msg_a', ordinal: 0, delta: 'lo' },
    });

    let items = buildTranscriptItems([], live);
    expect(items).toHaveLength(1);
    expect(items[0].kind).toBe('assistant');
    if (items[0].kind === 'assistant') {
      expect(items[0].blocks[0]).toMatchObject({
        kind: 'text',
        text: 'Hello',
        streaming: true,
      });
      expect(items[0].streaming).toBe(true);
    }

    live = applyLiveEvent(live, {
      type: 'session.step.ended',
      created: 1002,
      data: { ...baseData, assistantMessageID: 'msg_a', finish: 'stop' },
    });
    items = buildTranscriptItems([], live);
    expect(items[0].kind).toBe('assistant');
    if (items[0].kind === 'assistant') {
      expect(items[0].finish).toBe('stop');
      expect(items[0].streaming).toBe(false);
      expect(items[0].blocks[0]).toMatchObject({ kind: 'text', text: 'Hello', streaming: false });
    }
  });

  it('matches events to a session and normalizes prompt attachments', () => {
    expect(
      eventMatchesSession(
        { type: 'session.text.delta', data: { sessionID: 'ses_1' } },
        'ses_1',
      ),
    ).toBe(true);
    expect(
      eventMatchesSession(
        { type: 'session.text.delta', data: { sessionID: 'ses_2' } },
        'ses_1',
      ),
    ).toBe(false);
    expect(
      normalizePromptFiles([
        { uri: 'file://a', name: 'a.txt', description: 'text/plain' },
        { name: 'missing-uri' },
        null,
        { uri: '' },
      ]),
    ).toEqual([{ uri: 'file://a', name: 'a.txt', description: 'text/plain' }]);
  });
});
