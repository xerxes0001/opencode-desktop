import { describe, expect, it } from 'vitest';
import { HttpError } from '../../shared/api/errors';
import {
  advancePtyCursor,
  buildPtyWebSocketUrl,
  isPtyNotFound,
  parsePtyFrame,
  ptyCommandLabel,
  ptyStatusLabel,
} from './protocol';

function metaBytes(cursor: number): Uint8Array {
  const json = new TextEncoder().encode(JSON.stringify({ cursor }));
  const bytes = new Uint8Array(json.length + 1);
  bytes[0] = 0;
  bytes.set(json, 1);
  return bytes;
}

describe('PTY frame protocol', () => {
  it('parses leading-NUL meta frames and leaves output frames intact', () => {
    expect(parsePtyFrame(metaBytes(42))).toEqual({ kind: 'meta', cursor: 42 });

    const binary = new Uint8Array([104, 105, 10]);
    const output = parsePtyFrame(binary);
    expect(output.kind).toBe('output');
    if (output.kind === 'output') {
      expect(output.data).toBeInstanceOf(Uint8Array);
      expect(Array.from(output.data as Uint8Array)).toEqual([104, 105, 10]);
      expect(output.byteLength).toBe(3);
    }

    const text = parsePtyFrame('hello €');
    expect(text).toEqual({
      kind: 'output',
      data: 'hello €',
      byteLength: new TextEncoder().encode('hello €').byteLength,
    });

    expect(parsePtyFrame(new Uint8Array([1, 2, 3]))).toMatchObject({
      kind: 'output',
      byteLength: 3,
    });
    expect(parsePtyFrame(new Uint8Array([0]))).toMatchObject({ kind: 'output', byteLength: 1 });
  });

  it('advances output byte offsets from absolute meta cursors only', () => {
    const meta = parsePtyFrame(metaBytes(10));
    expect(advancePtyCursor(-1, meta)).toBe(10);

    const output = parsePtyFrame('abc');
    expect(advancePtyCursor(10, output)).toBe(13);
    expect(advancePtyCursor(-1, output)).toBe(-1);
  });

  it('builds ticket-authenticated ws/wss URLs with encoded ids and absolute cursor', () => {
    const url = buildPtyWebSocketUrl(
      { baseUrl: 'https://box.example:4097/' },
      'pty/a b',
      'ticket &+',
      -1,
    );
    expect(url).toBe(
      'wss://box.example:4097/api/pty/pty%2Fa%20b/connect?ticket=ticket%20%26%2B&cursor=-1',
    );
    expect(
      buildPtyWebSocketUrl({ baseUrl: 'http://127.0.0.1:4097' }, 'pty_1', 'tkt', 128),
    ).toBe('ws://127.0.0.1:4097/api/pty/pty_1/connect?ticket=tkt&cursor=128');
  });

  it('labels PTY status/command and detects not-found errors', () => {
    expect(ptyStatusLabel({ status: 'running' })).toBe('Running');
    expect(ptyStatusLabel({ status: 'exited' })).toBe('Exited');
    expect(ptyStatusLabel({ status: 'exited', exitCode: 7 })).toBe('Exited · 7');
    expect(ptyCommandLabel({ command: '/usr/bin/bash', args: ['-l'] })).toBe('/usr/bin/bash -l');
    expect(isPtyNotFound(new HttpError(404, 'missing'))).toBe(true);
    expect(isPtyNotFound(new HttpError(500, 'broken'))).toBe(false);
    expect(isPtyNotFound(new Error('network'))).toBe(false);
  });
});
