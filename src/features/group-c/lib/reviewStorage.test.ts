import { beforeEach, describe, expect, it } from 'vitest';
import {
  composeReviewPrompt,
  createReviewComment,
  readDiffMode,
  readGuidedMode,
  readReviewComments,
  readViewedFiles,
  writeAskAboutFileDraft,
  writeDiffMode,
  writeGuidedMode,
  writeReviewComments,
  writeViewedFiles,
} from './reviewStorage';
import { STORAGE_KEYS, storage } from '../../../shared/state/storage';

const SESSION = 'ses_test_1';

describe('reviewStorage', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('round-trips comments per session', () => {
    const comment = createReviewComment({
      file: 'src/a.ts',
      line: 12,
      side: 'new',
      excerpt: 'const x = 1;',
      text: '  Rename this.  ',
    });
    expect(comment.state).toBe('draft');
    expect(comment.text).toBe('Rename this.');
    writeReviewComments(SESSION, [comment]);
    expect(readReviewComments(SESSION)).toEqual([comment]);
    expect(readReviewComments('ses_other')).toEqual([]);
  });

  it('round-trips viewed files, guided mode and diff mode', () => {
    expect(readViewedFiles(SESSION)).toEqual({});
    writeViewedFiles(SESSION, { 'src/a.ts': true, 'src/b.ts': false });
    expect(readViewedFiles(SESSION)).toEqual({ 'src/a.ts': true });

    expect(readGuidedMode(SESSION)).toBe(true);
    writeGuidedMode(SESSION, false);
    expect(readGuidedMode(SESSION)).toBe(false);

    expect(readDiffMode(SESSION)).toBe('unified');
    writeDiffMode(SESSION, 'split');
    expect(readDiffMode(SESSION)).toBe('split');
  });

  it('appends the ask-about-file draft to an existing composer draft', () => {
    storage.writeJson(STORAGE_KEYS.drafts, { [SESSION]: 'Existing text' });
    writeAskAboutFileDraft(SESSION, 'src/a.ts');
    expect(storage.readJson<Record<string, string>>(STORAGE_KEYS.drafts, {})[SESSION]).toBe(
      'Existing text\nAbout src/a.ts: ',
    );

    storage.writeJson(STORAGE_KEYS.drafts, {});
    writeAskAboutFileDraft(SESSION, 'src/b.ts');
    expect(storage.readJson<Record<string, string>>(STORAGE_KEYS.drafts, {})[SESSION]).toBe(
      'About src/b.ts: ',
    );
  });

  it('composes one steer prompt from draft comments only', () => {
    const draft = createReviewComment({
      file: 'src/a.ts',
      line: 12,
      side: 'new',
      excerpt: 'const x = 1;',
      text: 'Rename this',
    });
    const fileLevel = createReviewComment({
      file: 'src/b.ts',
      line: null,
      side: 'context',
      excerpt: '',
      text: 'Split this file',
    });
    const sent = { ...draft, id: 'sent', state: 'sent' as const };
    const prompt = composeReviewPrompt([draft, fileLevel, sent]);
    expect(prompt).toBe(
      [
        'Review comments on the changes:',
        'src/a.ts:12 — Rename this',
        '> const x = 1;',
        'src/b.ts — Split this file',
      ].join('\n'),
    );
  });
});
