import { describe, expect, it } from 'vitest';
import { parseFileDiff, parseUnifiedPatch, summarizeDiffs, toSplitRows } from '../shared/api/diff';
import { SSEParser } from '../shared/api/sse';

const SAMPLE_PATCH = [
  'diff --git a/src/a.ts b/src/a.ts',
  '--- a/src/a.ts',
  '+++ b/src/a.ts',
  '@@ -1,3 +1,4 @@',
  ' const a = 1;',
  '-const b = 2;',
  '+const b = 3;',
  '+const c = 4;',
  ' export { a };',
  '@@ -10,1 +11,2 @@',
  ' tail',
  '+extra',
].join('\n');

describe('unified diff parsing', () => {
  it('parses hunks, counts and line numbers', () => {
    const parsed = parseUnifiedPatch(SAMPLE_PATCH);
    expect(parsed.parsed).toBe(true);
    expect(parsed.hunks).toHaveLength(2);
    expect(parsed.additions).toBe(3);
    expect(parsed.deletions).toBe(1);
    const [first] = parsed.hunks;
    expect(first.oldStart).toBe(1);
    expect(first.newStart).toBe(1);
    expect(first.lines[0]).toMatchObject({ kind: 'context', oldNo: 1, newNo: 1, text: 'const a = 1;' });
    expect(first.lines[1]).toMatchObject({ kind: 'deletion', oldNo: 2, text: 'const b = 2;' });
    expect(first.lines[2]).toMatchObject({ kind: 'addition', newNo: 2, text: 'const b = 3;' });
    expect(first.lines[3]).toMatchObject({ kind: 'addition', newNo: 3, text: 'const c = 4;' });
    expect(first.lines[4]).toMatchObject({ kind: 'context', oldNo: 3, newNo: 4, text: 'export { a };' });
  });

  it('tolerates a no-newline marker and raw fallback content', () => {
    const parsed = parseUnifiedPatch('@@ -1 +1 @@\n-old\n\\ No newline at end of file\n+new');
    expect(parsed.hunks[0].lines.map((line) => line.kind)).toEqual(['deletion', 'meta', 'addition']);
    const fallback = parseFileDiff({
      file: 'image.png',
      patch: 'Binary files differ',
      additions: 0,
      deletions: 0,
      status: 'modified',
    });
    expect(fallback.parsed).toBe(false);
    expect(fallback.rawFallback).toBe(true);
    expect(fallback.hunks).toEqual([]);
  });

  it('keeps hunk content that looks like a file header', () => {
    // A removed `-- note` line arrives as `--- note` and an added `++ i;` as `+++ i;`;
    // treating those as headers used to cut the rest of the hunk out of the review diff.
    const patch = [
      'diff --git a/db/schema.sql b/db/schema.sql',
      '--- a/db/schema.sql',
      '+++ b/db/schema.sql',
      '@@ -1,4 +1,4 @@',
      ' select 1;',
      '--- old comment',
      '+++ counter;',
      ' select 2;',
      ' select 3;',
    ].join('\n');
    const parsed = parseUnifiedPatch(patch);
    expect(parsed.hunks).toHaveLength(1);
    expect(parsed.hunks[0].lines.map((line) => `${line.kind}:${line.text}`)).toEqual([
      'context:select 1;',
      'deletion:-- old comment',
      'addition:++ counter;',
      'context:select 2;',
      'context:select 3;',
    ]);
    expect(parsed.hunks[0].lines[1]).toMatchObject({ oldNo: 2 });
    expect(parsed.hunks[0].lines[2]).toMatchObject({ newNo: 2 });
    expect(parsed.additions).toBe(1);
    expect(parsed.deletions).toBe(1);
  });

  it('still reads a --- / +++ pair after a completed hunk as the next file header', () => {
    const patch = [
      '@@ -1,1 +1,1 @@',
      '-a',
      '+b',
      '--- a/second.txt',
      '+++ b/second.txt',
      '@@ -1,1 +1,1 @@',
      '-c',
      '+d',
    ].join('\n');
    const parsed = parseUnifiedPatch(patch);
    expect(parsed.hunks).toHaveLength(2);
    expect(parsed.hunks[0].lines.map((line) => line.kind)).toEqual(['deletion', 'addition']);
    expect(parsed.hunks[1].lines.map((line) => line.kind)).toEqual(['deletion', 'addition']);
  });

  it('aligns additions and deletions for split view', () => {
    const parsed = parseUnifiedPatch(SAMPLE_PATCH);
    const rows = toSplitRows(parsed.hunks[0]);
    expect(rows[0].oldLine?.text).toBe('const a = 1;');
    expect(rows[0].newLine?.text).toBe('const a = 1;');
    expect(rows[1].oldLine?.text).toBe('const b = 2;');
    expect(rows[1].newLine?.text).toBe('const b = 3;');
    expect(rows[2].oldLine).toBeUndefined();
    expect(rows[2].newLine?.text).toBe('const c = 4;');
    expect(summarizeDiffs([{ additions: 3, deletions: 1 }, { additions: 2 }])).toEqual({
      files: 2,
      additions: 5,
      deletions: 1,
    });
  });
});

describe('SSE incremental parser', () => {
  it('handles split chunks, CRLF, comments, multi-line data and multiple frames', () => {
    const parser = new SSEParser();
    expect(parser.feed(': heartbeat\r\n\r\n')).toEqual([]);
    expect(parser.feed('data: {"type":"server.con')).toEqual([]);
    const rest = parser.feed(
      'nected"}\r\n\r\ndata: {"type":"session.renamed",\r\ndata: "data":{"sessionID":"s1","title":"Hi"}}\r\n\r\n',
    );
    expect(rest).toHaveLength(2);
    expect(rest[0].data).toBe('{"type":"server.connected"}');
    expect(JSON.parse(rest[1].data)).toEqual({
      type: 'session.renamed',
      data: { sessionID: 's1', title: 'Hi' },
    });
  });

  it('ignores comment-only frames and handles id/event fields', () => {
    const parser = new SSEParser();
    const messages = parser.feed('event: ping\nid: 7\ndata: hello\n\n:\n\n');
    expect(messages).toEqual([{ data: 'hello', event: 'ping', id: '7' }]);
  });
});
