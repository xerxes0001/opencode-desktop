import {
  ApiError,
  HttpError,
  IncompatibleServerError,
  TimeoutError,
  UnauthorizedError,
} from './errors';
import { probeInfo } from './http';
import type { ServerInfo } from './types';
import {
  isLoopbackHost,
  needsCleartextConsent,
  normalizeCandidate,
  safeOriginDisplay,
  suggestProfileName,
} from './url';

export const PAIRING_MAX_LENGTH = 8192;
export const PAIRING_MAX_URLS = 32;
export const PAIRING_MAX_URL_LENGTH = 2048;
export const PAIRING_DEFAULT_USERNAME = 'opencode';

export type PairingProblem =
  | 'empty'
  | 'too_long'
  | 'not_json'
  | 'shape'
  | 'no_urls'
  | 'urls_type'
  | 'too_many'
  | 'address_type'
  | 'address_long'
  | 'address_missing'
  | 'username_type'
  | 'password_missing'
  | 'password_type';

export interface PairingPayload {
  urls: string[];
  username: string;
  password: string;
  hostname?: string;
}

export type PairingParseResult =
  | { ok: true; payload: PairingPayload }
  | { ok: false; problem: PairingProblem; message: string };

export const PAIRING_PROBLEM_MESSAGES: Record<PairingProblem, string> = {
  empty: "That doesn't look like an OpenCode pairing code.",
  too_long: "That doesn't look like an OpenCode pairing code.",
  not_json: "That doesn't look like an OpenCode pairing code.",
  shape: "That doesn't look like an OpenCode pairing code.",
  no_urls: "That doesn't look like an OpenCode pairing code.",
  urls_type: 'This pairing code has an invalid address list.',
  too_many: 'This pairing code has an invalid address list.',
  address_type: 'This pairing code has an invalid address list.',
  address_long: 'This pairing code has an invalid address list.',
  address_missing: 'This pairing code has no server address. Run the pair command again.',
  username_type: "That doesn't look like an OpenCode pairing code.",
  password_missing: 'This pairing code is missing its password. Run the pair command again.',
  password_type: 'This pairing code is missing its password. Run the pair command again.',
};

/** True for anything shaped like a pairing code — including malformed ones A should explain. */
export function looksLikePairingPayload(raw: string): boolean {
  const trimmed = (raw ?? '').trim();
  if (trimmed.length < 2 || trimmed.length > PAIRING_MAX_LENGTH) return false;
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return false;
  return trimmed.includes('"urls"') || trimmed.includes("'urls'");
}

function nestingTooDeep(text: string): boolean {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (const ch of text) {
    if (escaped) {
      escaped = false;
      continue;
    }
    if (inString && ch === '\\') {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;
    if (ch === '{' || ch === '[') {
      depth += 1;
      if (depth > 32) return true;
    } else if (ch === '}' || ch === ']') {
      depth -= 1;
    }
  }
  return false;
}

function reject(problem: PairingProblem): PairingParseResult {
  return { ok: false, problem, message: PAIRING_PROBLEM_MESSAGES[problem] };
}

function validHostname(value: string): boolean {
  if (value.length < 1 || value.length > 253 || !/[A-Za-z]/.test(value)) return false;
  return value.split('.').every((label) => /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/.test(label));
}

/** Parses an `opencode2 pair` JSON payload. Never echoes the input or password in errors. */
export function parsePairingPayload(raw: string): PairingParseResult {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return reject('empty');
  if (trimmed.length > PAIRING_MAX_LENGTH) return reject('too_long');
  if (nestingTooDeep(trimmed)) return reject('not_json');
  let decoded: unknown;
  try {
    decoded = JSON.parse(trimmed);
  } catch {
    return reject('not_json');
  }
  if (!decoded || typeof decoded !== 'object' || Array.isArray(decoded)) {
    return reject('shape');
  }
  const obj = decoded as Record<string, unknown>;
  if (!('urls' in obj)) return reject('no_urls');
  if (!Array.isArray(obj.urls)) return reject('urls_type');
  if (obj.urls.length > PAIRING_MAX_URLS) return reject('too_many');
  const urls: string[] = [];
  for (const entry of obj.urls) {
    if (typeof entry !== 'string') return reject('address_type');
    const url = entry.trim();
    if (!url) continue;
    if (url.length > PAIRING_MAX_URL_LENGTH) return reject('address_long');
    if (!urls.includes(url)) urls.push(url);
  }
  if (!urls.length) return reject('address_missing');

  let username = PAIRING_DEFAULT_USERNAME;
  if (obj.username !== undefined && obj.username !== null) {
    if (typeof obj.username !== 'string') return reject('username_type');
    const trimmedUser = obj.username.trim();
    if (trimmedUser) username = trimmedUser;
  }
  if (!('password' in obj) || obj.password === undefined) return reject('password_missing');
  if (typeof obj.password !== 'string') return reject('password_type');
  const hostname =
    typeof obj.hostname === 'string' && validHostname(obj.hostname.trim()) ? obj.hostname.trim() : undefined;

  return {
    ok: true,
    payload: { urls, username, password: obj.password, hostname },
  };
}

function hostOf(url: string): string | null {
  const match = /^[A-Za-z][A-Za-z0-9+.-]*:\/\/([^/?#]*)/.exec(url.trim());
  if (!match) return null;
  const authority = match[1];
  const hostPort = authority.includes('@') ? authority.slice(authority.lastIndexOf('@') + 1) : authority;
  if (hostPort.startsWith('[')) return `${hostPort.substring(0, hostPort.indexOf(']') + 1)}`;
  return hostPort.split(':')[0] || null;
}

function hasCredentials(raw: string): boolean {
  try {
    const withScheme = raw.includes('://') ? raw : `http://${raw}`;
    const url = new URL(withScheme);
    return Boolean(url.username || url.password);
  } catch {
    return raw.includes('@');
  }
}

/** Desktop pairing prefers loopback addresses first; order is stable within each group. */
export function orderCandidates(urls: Iterable<string>, preferLoopback = true): string[] {
  const list = Array.from(urls);
  const loopback: string[] = [];
  const routable: string[] = [];
  for (const url of list) {
    const host = hostOf(url);
    if (host && isLoopbackHost(host)) loopback.push(url);
    else routable.push(url);
  }
  return preferLoopback ? [...loopback, ...routable] : [...routable, ...loopback];
}

export type PairingVerdict =
  | 'answered'
  | 'unreachable'
  | 'timeout'
  | 'password_rejected'
  | 'unhealthy'
  | 'starting'
  | 'not_opencode'
  | 'probe_failed'
  | 'invalid_address'
  | 'credentials_in_address'
  | 'needs_cleartext_consent'
  | 'skipped';

export interface PairingCandidateOutcome {
  rawUrl: string;
  display: string;
  origin: string | null;
  probed: boolean;
  verdict: PairingVerdict;
  label: string;
  message?: string;
  info?: ServerInfo;
}

export interface PairingSelection {
  ok: boolean;
  chosen: { origin: string; info: ServerInfo } | null;
  fallbackOrigin: string | null;
  outcomes: PairingCandidateOutcome[];
  heldForConsent: string[];
}

export const PAIRING_VERDICT_LABELS: Record<PairingVerdict, string> = {
  answered: 'Answered',
  unreachable: "Couldn't reach",
  timeout: 'Timed out',
  password_rejected: 'Wrong password',
  unhealthy: 'Server unavailable',
  starting: 'Server starting',
  not_opencode: "Not an OpenCode 2 server",
  probe_failed: "Couldn't check this address",
  invalid_address: 'Invalid address',
  credentials_in_address: 'Remove credentials from the address',
  needs_cleartext_consent: 'Skipped — unencrypted address needs permission',
  skipped: 'Skipped',
};

function verdictForError(error: unknown): { verdict: PairingVerdict; message?: string } {
  if (error instanceof UnauthorizedError) {
    return { verdict: 'password_rejected', message: error.message };
  }
  if (error instanceof TimeoutError) {
    return { verdict: 'timeout', message: error.message };
  }
  if (error instanceof IncompatibleServerError || (error instanceof HttpError && error.status === 404)) {
    return { verdict: 'not_opencode', message: error instanceof Error ? error.message : undefined };
  }
  if (error instanceof HttpError) {
    if (error.code === 'service_starting') return { verdict: 'starting', message: error.message };
    if (error.status === 503) return { verdict: 'unhealthy', message: error.message };
    if (error.status === 401) return { verdict: 'password_rejected', message: error.message };
    return { verdict: 'probe_failed', message: error.message };
  }
  if (error instanceof ApiError) {
    return { verdict: error.kind === 'network' ? 'unreachable' : 'probe_failed', message: error.message };
  }
  return { verdict: 'probe_failed', message: error instanceof Error ? error.message : undefined };
}

export interface ProbePairingOptions {
  preferLoopback?: boolean;
  confirmedCleartext?: Iterable<string>;
  signal?: AbortSignal;
  probe?: typeof probeInfo;
}

/**
 * Tries pairing addresses in desktop order, obeying cleartext consent and auth.
 * Password-rejected addresses are remembered as a fallback so the editor can ask for a password.
 */
export async function probePairing(
  payload: PairingPayload,
  options: ProbePairingOptions = {},
): Promise<PairingSelection> {
  const probe = options.probe ?? probeInfo;
  const confirmed = new Set(options.confirmedCleartext ?? []);
  const ordered = orderCandidates(payload.urls, options.preferLoopback ?? true);
  const outcomes: PairingCandidateOutcome[] = [];
  const heldForConsent: string[] = [];
  let chosen: PairingSelection['chosen'] = null;
  let fallbackOrigin: string | null = null;
  const seenOrigins = new Set<string>();

  for (let i = 0; i < ordered.length; i++) {
    const rawUrl = ordered[i];
    const display = safeOriginDisplay(rawUrl);
    if (chosen) {
      outcomes.push({
        rawUrl,
        display,
        origin: null,
        probed: false,
        verdict: 'skipped',
        label: PAIRING_VERDICT_LABELS.skipped,
      });
      continue;
    }
    if (hasCredentials(rawUrl)) {
      outcomes.push({
        rawUrl,
        display: '<invalid address>',
        origin: null,
        probed: false,
        verdict: 'credentials_in_address',
        label: PAIRING_VERDICT_LABELS.credentials_in_address,
      });
      continue;
    }
    const origin = normalizeCandidate(rawUrl);
    if (!origin) {
      outcomes.push({
        rawUrl,
        display,
        origin: null,
        probed: false,
        verdict: 'invalid_address',
        label: PAIRING_VERDICT_LABELS.invalid_address,
      });
      continue;
    }
    if (seenOrigins.has(origin)) {
      outcomes.push({
        rawUrl,
        display: origin,
        origin,
        probed: false,
        verdict: 'skipped',
        label: PAIRING_VERDICT_LABELS.skipped,
      });
      continue;
    }
    seenOrigins.add(origin);
    if (needsCleartextConsent(origin) && !confirmed.has(origin)) {
      heldForConsent.push(origin);
      outcomes.push({
        rawUrl,
        display: origin,
        origin,
        probed: false,
        verdict: 'needs_cleartext_consent',
        label: PAIRING_VERDICT_LABELS.needs_cleartext_consent,
      });
      continue;
    }
    try {
      const info = await probe(origin, payload.username, payload.password, { signal: options.signal });
      chosen = { origin, info };
      outcomes.push({
        rawUrl,
        display: origin,
        origin,
        probed: true,
        verdict: 'answered',
        label: PAIRING_VERDICT_LABELS.answered,
        info,
      });
    } catch (error) {
      const { verdict, message } = verdictForError(error);
      if (verdict === 'password_rejected' && !fallbackOrigin) fallbackOrigin = origin;
      outcomes.push({
        rawUrl,
        display: origin,
        origin,
        probed: true,
        verdict,
        label: PAIRING_VERDICT_LABELS[verdict],
        message,
      });
    }
  }

  return {
    ok: Boolean(chosen),
    chosen,
    fallbackOrigin,
    outcomes,
    heldForConsent,
  };
}

export function pairingSuggestedName(payload: PairingPayload, origin: string): string {
  return suggestProfileName(origin, payload.hostname);
}
