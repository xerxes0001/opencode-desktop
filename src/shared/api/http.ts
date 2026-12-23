import {
  HttpError,
  IncompatibleServerError,
  NetworkError,
  TimeoutError,
  UnauthorizedError,
} from './errors';

export interface ApiConnection {
  baseUrl: string;
  username: string;
  password: string;
}

export const DEFAULT_TIMEOUT_MS = 15_000;
export const PROBE_TIMEOUT_MS = 8_000;

export function encodeBasicAuth(username: string, password: string): string {
  const raw = `${username}:${password}`;
  const bytes = new TextEncoder().encode(raw);
  let binary = '';
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return `Basic ${btoa(binary)}`;
}

export function buildAuthHeader(connection: Pick<ApiConnection, 'username' | 'password'>): string {
  return encodeBasicAuth(connection.username, connection.password);
}

export function joinUrl(baseUrl: string, path: string): string {
  const base = baseUrl.replace(/\/+$/, '');
  const suffix = path.startsWith('/') ? path : `/${path}`;
  return `${base}${suffix}`;
}

export function buildQuery(params: Record<string, string | number | boolean | undefined | null>): string {
  const parts: string[] = [];
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue;
    const encodedKey = encodeURIComponent(key);
    const encodedValue = encodeURIComponent(String(value));
    parts.push(`${encodedKey}=${encodedValue}`);
  }
  return parts.length ? `?${parts.join('&')}` : '';
}

export function locationQuery(location?: string | { directory?: string }): Record<string, string> {
  if (!location) return {};
  const directory = typeof location === 'string' ? location : location.directory;
  return directory ? { 'location[directory]': directory } : {};
}

export interface RequestOptions {
  method?: string;
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  timeoutMs?: number;
  signal?: AbortSignal;
  headers?: Record<string, string>;
  rawBody?: BodyInit | null;
}

function isJsonContent(response: Response): boolean {
  const type = response.headers.get('content-type') ?? '';
  return type.includes('application/json') || type.includes('+json');
}

export async function responseToError(response: Response): Promise<HttpError | UnauthorizedError> {
  let text = '';
  try {
    text = await response.text();
  } catch {
    text = '';
  }
  let parsed: Record<string, unknown> | null = null;
  if (text) {
    try {
      const maybe = JSON.parse(text);
      if (maybe && typeof maybe === 'object') parsed = maybe as Record<string, unknown>;
    } catch {
      parsed = null;
    }
  }
  const tag = typeof parsed?._tag === 'string' ? parsed._tag : undefined;
  const rawMessage =
    (typeof parsed?.message === 'string' && parsed.message) ||
    (typeof parsed?.error === 'string' && parsed.error) ||
    (typeof parsed?.error === 'object' && parsed.error && typeof (parsed.error as Record<string, unknown>).message === 'string'
      ? ((parsed.error as Record<string, unknown>).message as string)
      : undefined);
  const field = typeof parsed?.field === 'string' ? parsed.field : undefined;

  if (response.status === 401) {
    return new UnauthorizedError(rawMessage || 'Server password rejected.', text || undefined);
  }

  if (response.status === 503) {
    if (tag === 'service_starting' || /starting/i.test(rawMessage ?? '')) {
      return new HttpError(503, 'Server is starting — retry in a moment.', {
        code: tag ?? 'service_starting',
        field,
        details: text || undefined,
      });
    }
    if (tag === 'service_stopping' || /stopping/i.test(rawMessage ?? '')) {
      return new HttpError(503, 'Server is stopping — try again in a moment.', {
        code: tag ?? 'service_stopping',
        field,
        details: text || undefined,
      });
    }
    if (tag === 'service_failed' || /failed/i.test(rawMessage ?? '')) {
      return new HttpError(503, 'The server failed to start.', {
        code: tag ?? 'service_failed',
        field,
        details: text || undefined,
      });
    }
    return new HttpError(503, rawMessage || 'Server is unavailable right now — retry in a moment.', {
      code: tag,
      field,
      details: text || undefined,
    });
  }

  const friendly = rawMessage || `Request failed (HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ''}).`;
  return new HttpError(response.status, friendly, {
    code: tag,
    field,
    details: text && text !== rawMessage ? text : undefined,
  });
}

export async function rawRequest(
  connection: ApiConnection,
  path: string,
  options: RequestOptions = {},
): Promise<Response> {
  const url = `${joinUrl(connection.baseUrl, path)}${buildQuery(options.query ?? {})}`;
  const controller = new AbortController();
  let timedOut = false;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onAbort = () => controller.abort();
  if (options.signal) {
    if (options.signal.aborted) controller.abort();
    else options.signal.addEventListener('abort', onAbort, { once: true });
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
    Authorization: buildAuthHeader(connection),
    ...(options.headers ?? {}),
  };
  let body: BodyInit | null | undefined;
  if (options.rawBody !== undefined) {
    body = options.rawBody;
  } else if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }

  try {
    const response = await fetch(url, {
      method: options.method ?? 'GET',
      headers,
      body,
      signal: controller.signal,
      cache: 'no-store',
    });
    if (response.status === 401) {
      throw await responseToError(response);
    }
    if (!response.ok) {
      throw await responseToError(response);
    }
    return response;
  } catch (error) {
    if (error instanceof HttpError || error instanceof UnauthorizedError) {
      throw error;
    }
    if (timedOut) {
      throw new TimeoutError('The server took too long to respond.');
    }
    if (options.signal?.aborted) {
      throw new NetworkError('Request cancelled.', 'Client aborted the request.');
    }
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new TimeoutError('The request was cancelled.');
    }
    const detail = error instanceof Error ? error.message : String(error);
    throw new NetworkError('Could not reach the server. Check the address and that OpenCode is running.', detail);
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', onAbort);
  }
}

export async function requestJson<T>(
  connection: ApiConnection,
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const response = await rawRequest(connection, path, options);
  if (response.status === 204 || response.status === 205) {
    return undefined as T;
  }
  const text = await response.text();
  if (!text) return undefined as T;
  if (!isJsonContent(response)) {
    // Some servers omit content-type on JSON; still attempt to parse, otherwise fail clearly.
    try {
      return JSON.parse(text) as T;
    } catch {
      throw new HttpError(response.status, 'The server returned an unreadable response.', {
        details: text.slice(0, 500),
      });
    }
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new HttpError(response.status, 'The server returned invalid JSON.', {
      details: text.slice(0, 500),
    });
  }
}

export async function requestVoid(
  connection: ApiConnection,
  path: string,
  options: RequestOptions = {},
): Promise<void> {
  await rawRequest(connection, path, options);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Probes GET /api/info with Basic auth. Never unauthenticated; no health endpoint fallback.
 * Automatically retries a 503 "service_starting" response once (short pause).
 */
export async function probeInfo(
  baseUrl: string,
  username: string,
  password: string,
  options: { signal?: AbortSignal; retryOnStarting?: boolean } = {},
): Promise<import('./types').ServerInfo> {
  const connection: ApiConnection = {
    baseUrl,
    username: username.trim() || 'opencode',
    password,
  };
  const doProbe = async () => {
    try {
      const payload = await requestJson<unknown>(connection, '/api/info', {
        timeoutMs: PROBE_TIMEOUT_MS,
        signal: options.signal,
      });
      const candidate =
        payload && typeof payload === 'object' && 'data' in payload
          ? (payload as { data?: unknown }).data
          : payload;
      if (
        !candidate ||
        typeof candidate !== 'object' ||
        typeof (candidate as { version?: unknown }).version !== 'string' ||
        !(candidate as { version: string }).version
      ) {
        throw new IncompatibleServerError();
      }
      return candidate as import('./types').ServerInfo;
    } catch (error) {
      if (error instanceof HttpError && (error.status === 404 || error.status === 405)) {
        throw new IncompatibleServerError("This doesn't look like an OpenCode 2 server.", error.details);
      }
      throw error;
    }
  };

  try {
    return await doProbe();
  } catch (error) {
    if (
      options.retryOnStarting !== false &&
      error instanceof HttpError &&
      error.status === 503 &&
      error.code === 'service_starting'
    ) {
      await sleep(750);
      return doProbe();
    }
    throw error;
  }
}
