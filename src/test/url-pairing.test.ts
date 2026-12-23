import { describe, expect, it, vi } from 'vitest';
import {
  looksLikePairingPayload,
  orderCandidates,
  parsePairingPayload,
  probePairing,
} from '../shared/api/pairing';
import {
  isLoopbackHost,
  isLoopbackUrl,
  needsCleartextConsent,
  normalizeCandidate,
  normalizeServerUrl,
  safeOriginDisplay,
} from '../shared/api/url';
import { HttpError, UnauthorizedError } from '../shared/api/errors';

describe('server URL normalization', () => {
  it('trims, strips /api and normalizes host casing', () => {
    expect(normalizeServerUrl('  HTTP://LocalHost:4097/api/  ')).toBe('http://localhost:4097');
    expect(normalizeServerUrl('https://Example.com:443')).toBe('https://example.com');
    expect(normalizeServerUrl('http://127.0.0.1:4097')).toBe('http://127.0.0.1:4097');
  });

  it.each([
    '',
    'localhost:4097',
    'ftp://localhost:4097',
    'http://user:pass@localhost:4097',
    'http://localhost:4097?token=abc',
    'http://localhost:4097/#fragment',
    'http://localhost:4097/custom',
  ])('rejects unusable address %j', (value) => {
    expect(() => normalizeServerUrl(value)).toThrow();
  });

  it('normalizes candidates with a default scheme and rejects spaces', () => {
    expect(normalizeCandidate('localhost:4097/api')).toBe('http://localhost:4097');
    expect(normalizeCandidate('not a url')).toBeNull();
    expect(normalizeCandidate('')).toBeNull();
    expect(normalizeCandidate('ftp://localhost')).toBeNull();
  });

  it('classifies loopback and cleartext consent', () => {
    expect(isLoopbackHost('localhost')).toBe(true);
    expect(isLoopbackHost('127.0.0.1')).toBe(true);
    expect(isLoopbackHost('::1')).toBe(true);
    expect(isLoopbackHost('192.168.1.10')).toBe(false);
    expect(isLoopbackUrl('http://[::1]:4097')).toBe(true);
    expect(needsCleartextConsent('http://192.168.1.10:4097')).toBe(true);
    expect(needsCleartextConsent('http://127.0.0.1:4097')).toBe(false);
    expect(needsCleartextConsent('https://192.168.1.10:4097')).toBe(false);
    expect(safeOriginDisplay('http://user:secret@host:4097/path?q=1')).toBe('http://host:4097');
  });
});

describe('pairing payload parsing', () => {
  const validPayload = JSON.stringify({
    urls: ['http://192.168.1.20:4097', 'http://127.0.0.1:4097'],
    username: '',
    password: 'fake-pairing-password',
    hostname: 'laptop.local',
  });

  it('recognises and parses a pairing payload', () => {
    expect(looksLikePairingPayload(validPayload)).toBe(true);
    const result = parsePairingPayload(validPayload);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.payload.urls).toEqual(['http://192.168.1.20:4097', 'http://127.0.0.1:4097']);
    expect(result.payload.username).toBe('opencode');
    expect(result.payload.hostname).toBe('laptop.local');
  });

  it('never echoes the password or raw input in errors', () => {
    const bad = JSON.stringify({ urls: ['http://localhost:1'], username: 'opencode' });
    const result = parsePairingPayload(bad);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.problem).toBe('password_missing');
    expect(JSON.stringify(result)).not.toContain('fake-pairing-password');
  });

  it('classifies malformed pairing payloads', () => {
    expect(parsePairingPayload('')).toMatchObject({ ok: false, problem: 'empty' });
    expect(parsePairingPayload('hello')).toMatchObject({ ok: false, problem: 'not_json' });
    expect(parsePairingPayload('[]')).toMatchObject({ ok: false, problem: 'shape' });
    expect(parsePairingPayload('{"urls":"x"}')).toMatchObject({ ok: false, problem: 'urls_type' });
    expect(parsePairingPayload('{"urls":["  "],"password":"x"}')).toMatchObject({
      ok: false,
      problem: 'address_missing',
    });
    expect(parsePairingPayload('{"urls":["http://a:1"],"password":123}')).toMatchObject({
      ok: false,
      problem: 'password_type',
    });
    expect(parsePairingPayload('{"urls":["http://a:1"],"username":5,"password":"x"}')).toMatchObject({
      ok: false,
      problem: 'username_type',
    });
  });

  it('orders loopback first while keeping stable order and deduping is caller-friendly', () => {
    const ordered = orderCandidates([
      'https://remote.example:4097',
      'http://localhost:4097',
      'http://192.168.1.4:4097',
      'http://[::1]:4097',
    ]);
    expect(ordered).toEqual([
      'http://localhost:4097',
      'http://[::1]:4097',
      'https://remote.example:4097',
      'http://192.168.1.4:4097',
    ]);
  });

  it('probes candidates with injected transport, holds cleartext and records fallback auth failures', async () => {
    const probe = vi.fn(async (url: string) => {
      if (url === 'http://127.0.0.1:4097') {
        return { version: '2.1.1' };
      }
      throw new UnauthorizedError();
    });
    const selection = await probePairing(
      {
        urls: ['http://192.168.1.4:4097', 'http://127.0.0.1:4097', 'http://localhost:4097'],
        username: 'opencode',
        password: 'fake',
      },
      { probe },
    );
    expect(selection.ok).toBe(true);
    expect(selection.chosen?.origin).toBe('http://127.0.0.1:4097');
    expect(selection.outcomes[0]).toMatchObject({
      origin: 'http://127.0.0.1:4097',
      verdict: 'answered',
    });
    expect(selection.outcomes[1].verdict).toBe('skipped');
    expect(selection.heldForConsent).toEqual([]);

    const held = await probePairing(
      { urls: ['http://192.168.1.4:4097'], username: 'opencode', password: 'fake' },
      { probe },
    );
    expect(held.ok).toBe(false);
    expect(held.heldForConsent).toEqual(['http://192.168.1.4:4097']);
    expect(held.outcomes[0].verdict).toBe('needs_cleartext_consent');

    const consented = await probePairing(
      { urls: ['http://192.168.1.4:4097'], username: 'opencode', password: 'fake' },
      { probe: vi.fn(async () => ({ version: '2.1.1' })), confirmedCleartext: ['http://192.168.1.4:4097'] },
    );
    expect(consented.ok).toBe(true);
    expect(consented.chosen?.origin).toBe('http://192.168.1.4:4097');

    const rejectedProbe = vi.fn(async () => {
      throw new UnauthorizedError();
    });
    const rejected = await probePairing(
      { urls: ['http://localhost:4097'], username: 'opencode', password: 'wrong' },
      { probe: rejectedProbe },
    );
    expect(rejected.ok).toBe(false);
    expect(rejected.fallbackOrigin).toBe('http://localhost:4097');
    expect(rejected.outcomes[0].verdict).toBe('password_rejected');

    const startingProbe = vi.fn(async () => {
      throw new HttpError(503, 'starting', { code: 'service_starting' });
    });
    const starting = await probePairing(
      { urls: ['http://localhost:4097'], username: 'opencode', password: 'fake' },
      { probe: startingProbe },
    );
    expect(starting.outcomes[0].verdict).toBe('starting');
  });
});
