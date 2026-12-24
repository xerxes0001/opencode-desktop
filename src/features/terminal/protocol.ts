import type { ApiConnection, PtyInfo } from '../../shared/api';
import { buildQuery, joinUrl } from '../../shared/api/http';

export type PtyFrame =
  | { kind: 'meta'; cursor: number }
  | { kind: 'output'; data: string | Uint8Array; byteLength: number };

const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder();

function toBytes(data: ArrayBuffer | ArrayBufferView): Uint8Array {
  if (ArrayBuffer.isView(data)) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  return new Uint8Array(data);
}

function parseMeta(bytes: Uint8Array): number | null {
  if (bytes.length < 3 || bytes[0] !== 0) return null;
  try {
    const parsed: unknown = JSON.parse(utf8Decoder.decode(bytes.subarray(1)));
    if (!parsed || typeof parsed !== 'object') return null;
    const cursor = (parsed as { cursor?: unknown }).cursor;
    return typeof cursor === 'number' && Number.isFinite(cursor) && cursor >= 0 ? cursor : null;
  } catch {
    return null;
  }
}

/** Decode one PTY WebSocket frame: binary/text output bytes or a `0x00` JSON meta frame. */
export function parsePtyFrame(raw: string | ArrayBuffer | ArrayBufferView): PtyFrame {
  if (typeof raw === 'string') {
    return { kind: 'output', data: raw, byteLength: utf8Encoder.encode(raw).byteLength };
  }
  const bytes = toBytes(raw);
  const cursor = parseMeta(bytes);
  if (cursor !== null) return { kind: 'meta', cursor };
  return { kind: 'output', data: bytes, byteLength: bytes.byteLength };
}

/** Advance the absolute byte cursor after applying a frame. Unknown cursors stay `-1` until meta arrives. */
export function advancePtyCursor(current: number, frame: PtyFrame): number {
  if (frame.kind === 'meta') return frame.cursor;
  if (current < 0) return -1;
  return current + frame.byteLength;
}

/**
 * Build the PTY WebSocket URL. Authentication uses the single-use ticket in the query;
 * `cursor` is an absolute byte offset (`-1` replays all retained history).
 */
export function buildPtyWebSocketUrl(
  connection: Pick<ApiConnection, 'baseUrl'>,
  ptyId: string,
  ticket: string,
  cursor = -1,
): string {
  const httpUrl = joinUrl(connection.baseUrl, `/api/pty/${encodeURIComponent(ptyId)}/connect`);
  const wsBase = httpUrl.replace(/^http/i, 'ws');
  return `${wsBase}${buildQuery({ ticket, cursor })}`;
}

export function ptyStatusLabel(pty: Pick<PtyInfo, 'status' | 'exitCode'>): string {
  if (pty.status === 'running') return 'Running';
  return typeof pty.exitCode === 'number' ? `Exited · ${pty.exitCode}` : 'Exited';
}

export function ptyCommandLabel(pty: Pick<PtyInfo, 'command' | 'args'>): string {
  return [pty.command, ...(Array.isArray(pty.args) ? pty.args : [])].filter(Boolean).join(' ');
}

export function isPtyNotFound(cause: unknown): boolean {
  if (!cause || typeof cause !== 'object') return false;
  const status = (cause as { status?: unknown }).status;
  return status === 404;
}
