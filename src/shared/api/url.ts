import { ValidationError } from './errors';

/**
 * Normalizes a server base URL to its origin (optionally stripping a trailing /api).
 * Rejects embedded credentials, queries, hashes and non-root server paths.
 * Never defaults to any host — the address always comes from the user's profile.
 */
export function normalizeServerUrl(raw: string): string {
  const text = (raw ?? '').trim();
  if (!text) {
    throw new ValidationError('Enter a valid http:// or https:// address.', 'url');
  }
  if (text.length > 2048) {
    throw new ValidationError('Enter a valid http:// or https:// address.', 'url');
  }
  if (!/^https?:\/\//i.test(text)) {
    throw new ValidationError('Enter a valid http:// or https:// address.', 'url');
  }
  let parsed: URL;
  try {
    parsed = new URL(text);
  } catch {
    throw new ValidationError('Enter a valid http:// or https:// address.', 'url');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new ValidationError('Enter a valid http:// or https:// address.', 'url');
  }
  if (parsed.username || parsed.password) {
    throw new ValidationError('Remove the username or password from the address.', 'url');
  }
  if (parsed.search || parsed.hash) {
    throw new ValidationError('Enter only the server address, without a query or fragment.', 'url');
  }
  const path = parsed.pathname.replace(/\/+$/, '');
  if (path && path.toLowerCase() !== '/api') {
    throw new ValidationError('Enter only the server address (for example https://host:port).', 'url');
  }
  if (!parsed.hostname) {
    throw new ValidationError('Enter a valid http:// or https:// address.', 'url');
  }
  // URL normalizes host casing, IPv6 brackets and default ports for us.
  return `${parsed.protocol}//${parsed.host}`;
}

/** Native-style candidate cleanup: trims, adds http:// when absent, removes /api, lowercases host. */
export function normalizeCandidate(raw: string): string | null {
  const text = (raw ?? '').trim();
  if (!text || text.length > 2048 || /\s/.test(text)) return null;
  const withScheme = text.includes('://') ? text : `http://${text}`;
  try {
    return normalizeServerUrl(withScheme);
  } catch {
    return null;
  }
}

export function isLoopbackHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  return host === 'localhost' || host === '::1' || host === '0.0.0.0' || host.startsWith('127.');
}

export function isLoopbackUrl(url: string): boolean {
  try {
    return isLoopbackHost(new URL(url).hostname);
  } catch {
    return false;
  }
}

export function needsCleartextConsent(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' && !isLoopbackHost(parsed.hostname);
  } catch {
    return false;
  }
}

/** Safe display origin: scheme + host[:port], never credentials/path/query. */
export function safeOriginDisplay(raw: string): string {
  try {
    const url = new URL(raw.includes('://') ? raw : `http://${raw}`);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '<invalid address>';
    return `${url.protocol}//${url.host}`;
  } catch {
    return '<invalid address>';
  }
}

export function hostLabel(raw: string): string {
  try {
    const url = new URL(raw);
    return url.hostname.replace(/^\[|\]$/g, '') || 'Computer';
  } catch {
    return 'Computer';
  }
}

export function suggestProfileName(url: string, hostname?: string): string {
  const host = hostname?.trim() || hostLabel(url);
  return host || 'Computer';
}

export function isProbablyUrl(raw: string): boolean {
  const text = (raw ?? '').trim();
  if (!text) return false;
  if (/^https?:\/\//i.test(text)) return true;
  // Bare host:port or hostname (no whitespace, at least one dot or colon)
  return !/\s/.test(text) && /^(\[[0-9a-fA-F:]+\]|[A-Za-z0-9.-]+)(:\d{1,5})?(\/api\/?)?$/.test(text);
}
