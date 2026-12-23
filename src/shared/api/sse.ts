import { ApiError, NetworkError, TimeoutError, UnauthorizedError, isUnauthorized } from './errors';
import { buildAuthHeader, joinUrl, responseToError, type ApiConnection } from './http';
import type { EventEnvelope } from './types';

export interface SSEMessage {
  data: string;
  event?: string;
  id?: string;
}

/** Incremental SSE frame parser (handles CRLF, comments, multi-line data, chunk boundaries). */
export class SSEParser {
  private buffer = '';

  feed(chunk: string): SSEMessage[] {
    this.buffer = (this.buffer + chunk).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const messages: SSEMessage[] = [];
    let boundary = this.buffer.indexOf('\n\n');
    while (boundary !== -1) {
      const frame = this.buffer.slice(0, boundary);
      this.buffer = this.buffer.slice(boundary + 2);
      const parsed = parseSSEFrame(frame);
      if (parsed) messages.push(parsed);
      boundary = this.buffer.indexOf('\n\n');
    }
    return messages;
  }

  reset(): void {
    this.buffer = '';
  }
}

export function parseSSEFrame(frame: string): SSEMessage | null {
  if (!frame.trim()) return null;
  const dataLines: string[] = [];
  let event: string | undefined;
  let id: string | undefined;
  for (const line of frame.split('\n')) {
    if (!line || line.startsWith(':')) continue;
    const colon = line.indexOf(':');
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? '' : line.slice(colon + 1);
    if (value.startsWith(' ')) value = value.slice(1);
    if (field === 'data') dataLines.push(value);
    else if (field === 'event') event = value;
    else if (field === 'id') id = value;
  }
  if (!dataLines.length) return null;
  return { data: dataLines.join('\n'), event, id };
}

export const SSE_IDLE_WATCHDOG_MS = 45_000;
export const SSE_BACKOFF_MS = [1_000, 2_000, 4_000, 8_000, 15_000] as const;

export type EventStreamStatus = 'connected' | 'offline' | 'unauthorized';

export interface EventStreamOptions {
  connection: ApiConnection;
  signal: AbortSignal;
  onEvent: (event: EventEnvelope) => void;
  onStatus: (status: EventStreamStatus, error?: unknown) => void;
  onParseError?: (error: unknown, raw: string) => void;
  idleTimeoutMs?: number;
}

function abortableSleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Maintains a streaming fetch to /api/event with Authorization header (never EventSource).
 * Reconnects with 1s → 2s → 4s → 8s → 15s backoff; stops on 401 until restarted after password update.
 * Resolves when the outer signal aborts or the server rejects auth.
 */
export async function runEventStream(options: EventStreamOptions): Promise<void> {
  const { connection, signal, onEvent, onStatus } = options;
  const idleTimeoutMs = options.idleTimeoutMs ?? SSE_IDLE_WATCHDOG_MS;
  let attempt = 0;

  while (!signal.aborted) {
    const controller = new AbortController();
    let idleTimer: ReturnType<typeof setTimeout> | undefined;
    let timedOut = false;
    const onOuterAbort = () => controller.abort();
    signal.addEventListener('abort', onOuterAbort, { once: true });
    if (signal.aborted) controller.abort();

    const resetIdle = () => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, idleTimeoutMs);
    };

    try {
      resetIdle();
      const response = await fetch(joinUrl(connection.baseUrl, '/api/event'), {
        method: 'GET',
        headers: {
          Accept: 'text/event-stream',
          Authorization: buildAuthHeader(connection),
        },
        signal: controller.signal,
        cache: 'no-store',
      });
      if (response.status === 401) {
        throw await responseToError(response);
      }
      if (!response.ok) {
        throw await responseToError(response);
      }
      if (!response.body) {
        throw new NetworkError('The server returned an empty event stream.');
      }
      attempt = 0;
      onStatus('connected');
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      const parser = new SSEParser();
      while (!signal.aborted) {
        const { done, value } = await reader.read();
        if (done) break;
        resetIdle();
        const text = decoder.decode(value, { stream: true });
        for (const message of parser.feed(text)) {
          let parsed: unknown;
          try {
            parsed = JSON.parse(message.data);
          } catch (error) {
            options.onParseError?.(error, message.data);
            continue;
          }
          if (
            parsed &&
            typeof parsed === 'object' &&
            typeof (parsed as { type?: unknown }).type === 'string'
          ) {
            onEvent(parsed as EventEnvelope);
          }
        }
      }
      if (signal.aborted) break;
      throw new NetworkError('The connection to the server was lost.', 'Event stream ended.');
    } catch (error) {
      if (signal.aborted) break;
      if (error instanceof UnauthorizedError || isUnauthorized(error)) {
        onStatus('unauthorized', error);
        return;
      }
      const reported =
        timedOut
          ? new TimeoutError('The server stopped responding.', `No event stream data for ${Math.round(idleTimeoutMs / 1000)}s.`)
          : error instanceof ApiError
            ? error
            : new NetworkError(
                'The connection to the server was lost.',
                error instanceof Error ? error.message : String(error),
              );
      onStatus('offline', reported);
    } finally {
      if (idleTimer) clearTimeout(idleTimer);
      signal.removeEventListener('abort', onOuterAbort);
    }

    if (signal.aborted) break;
    const delay = SSE_BACKOFF_MS[Math.min(attempt, SSE_BACKOFF_MS.length - 1)];
    attempt += 1;
    await abortableSleep(delay, signal);
  }
}
