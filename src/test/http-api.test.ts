import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, setApiConnection } from '../shared/api/api';
import {
  encodeBasicAuth,
  probeInfo,
  requestJson,
  responseToError,
  type ApiConnection,
} from '../shared/api/http';
import { HttpError, IncompatibleServerError, UnauthorizedError } from '../shared/api/errors';

const connection: ApiConnection = {
  baseUrl: 'http://example.test:4097',
  username: 'opencode',
  password: 'fake-test-password',
};

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  setApiConnection(null);
});

describe('HTTP helpers', () => {
  it('encodes Basic auth and never exposes credentials in URLs', async () => {
    expect(encodeBasicAuth('opencode', 'fake-test-password')).toBe(
      `Basic ${btoa('opencode:fake-test-password')}`,
    );
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(String(input)).toBe('http://example.test:4097/api/info');
      expect(String(input)).not.toContain('fake-test-password');
      expect((init?.headers as Record<string, string>).Authorization).toBe(
        `Basic ${btoa('opencode:fake-test-password')}`,
      );
      return jsonResponse({ version: '2.1.1' });
    });
    vi.stubGlobal('fetch', fetchMock);
    await probeInfo(connection.baseUrl, connection.username, connection.password);
  });

  it('maps 401 and tagged 503 responses to typed errors', async () => {
    const unauthorized = await responseToError(new Response('{"message":"nope"}', { status: 401 }));
    expect(unauthorized).toBeInstanceOf(UnauthorizedError);
    const starting = await responseToError(
      new Response(JSON.stringify({ _tag: 'service_starting', message: 'starting' }), {
        status: 503,
        headers: { 'content-type': 'application/json' },
      }),
    );
    expect(starting).toBeInstanceOf(HttpError);
    expect(starting.message).toContain('starting');
    expect((starting as HttpError).code).toBe('service_starting');
  });

  it('rejects a non-OpenCode /api/info payload with IncompatibleServerError', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ hello: 'world' })));
    await expect(probeInfo(connection.baseUrl, 'opencode', 'fake')).rejects.toBeInstanceOf(
      IncompatibleServerError,
    );
  });

  it('sends JSON writes with auth and content-type headers and reads tolerant envelopes', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/api/session?limit=50&order=desc&archived=false&parentID=null')) {
        return jsonResponse({
          data: [
            {
              id: 'ses_1',
              projectID: 'prj_1',
              cost: 0,
              tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
              time: { created: 1000, updated: 2000 },
              location: { directory: '/work' },
            },
          ],
          cursor: { next: 'abc' },
        });
      }
      if (url.endsWith('/api/project')) {
        return jsonResponse([{ id: 'prj_1', canonical: '/work/project' }]);
      }
      if (url.endsWith('/api/permission/request')) {
        return jsonResponse({ data: [{ id: 'per_1', sessionID: 'ses_1', action: 'bash' }] });
      }
      if (url.endsWith('/api/session/ses_1/prompt')) {
        expect(init?.method).toBe('POST');
        expect((init?.headers as Record<string, string>)['Content-Type']).toBe('application/json');
        expect(JSON.parse(String(init?.body))).toEqual({ text: 'Hello', delivery: 'steer' });
        return jsonResponse({
          data: { id: 'inb_1', sessionID: 'ses_1', type: 'user', payload: { text: 'Hello' } },
        });
      }
      return jsonResponse({}, 404);
    });
    vi.stubGlobal('fetch', fetchMock);
    setApiConnection(connection);

    const sessions = await api.listSessions({ limit: 50, order: 'desc', archived: false, parentID: null });
    expect(sessions.data[0].id).toBe('ses_1');
    expect(sessions.cursor?.next).toBe('abc');

    const projects = await api.listProjects();
    expect(projects[0].canonical).toBe('/work/project');

    const permissions = await api.listPermissions();
    expect(permissions[0].id).toBe('per_1');

    const inbox = await api.sendPrompt('ses_1', { text: 'Hello', delivery: 'steer' });
    expect(inbox.id).toBe('inb_1');

    await expect(requestJson(connection, '/api/nope')).rejects.toBeInstanceOf(HttpError);
  });

  it('reports a network failure without leaking the password', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('socket failed');
      }),
    );
    await expect(api.listSessions()).rejects.toThrow(/No active server connection/);
    setApiConnection(connection);
    await expect(api.listSessions()).rejects.toMatchObject({ kind: 'network' });
    await expect(api.listSessions()).rejects.toThrow(/Could not reach the server/);
    try {
      await api.listSessions();
    } catch (error) {
      expect(String(error)).not.toContain('fake-test-password');
    }
  });

  it('uses authenticated PTY REST routes and requests connect tickets with the ticket header', async () => {
    const pty = (overrides: Record<string, unknown> = {}) => ({
      id: 'pty_1',
      title: 'Shell',
      command: '/usr/bin/bash',
      args: ['-l'],
      cwd: '/work',
      status: 'running',
      pid: 42,
      ...overrides,
    });
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const headers = init?.headers as Record<string, string>;
      expect(headers.Authorization).toBe(`Basic ${btoa('opencode:fake-test-password')}`);
      if (url === 'http://example.test:4097/api/pty' && method === 'GET') {
        return jsonResponse({ data: [pty()] });
      }
      if (url === 'http://example.test:4097/api/pty' && method === 'POST') {
        expect(JSON.parse(String(init?.body))).toEqual({});
        return jsonResponse({ data: pty({ id: 'pty_new' }) }, 201);
      }
      if (url === 'http://example.test:4097/api/pty/pty_1' && method === 'GET') {
        return jsonResponse({ data: pty() });
      }
      if (url === 'http://example.test:4097/api/pty/pty_1' && method === 'PUT') {
        expect(JSON.parse(String(init?.body))).toEqual({ size: { rows: 30, cols: 100 } });
        return jsonResponse({ data: pty({ size: { rows: 30, cols: 100 } }) });
      }
      if (url === 'http://example.test:4097/api/pty/pty_1' && method === 'DELETE') {
        return new Response(null, { status: 204 });
      }
      if (
        url === 'http://example.test:4097/api/pty/pty_1/connect-token' &&
        method === 'POST'
      ) {
        expect(headers['x-opencode-ticket']).toBe('1');
        return jsonResponse({ data: { ticket: 'ticket-123', expires_in: 60 } });
      }
      return jsonResponse({}, 404);
    });
    vi.stubGlobal('fetch', fetchMock);
    setApiConnection(connection);

    expect((await api.listPtys())[0].id).toBe('pty_1');
    expect((await api.createPty({})).id).toBe('pty_new');
    expect((await api.getPty('pty_1')).cwd).toBe('/work');
    expect((await api.updatePty('pty_1', { size: { rows: 30, cols: 100 } })).size).toEqual({
      rows: 30,
      cols: 100,
    });
    await api.deletePty('pty_1');
    expect(await api.createPtyConnectToken('pty_1')).toEqual({
      ticket: 'ticket-123',
      expires_in: 60,
    });
    expect(fetchMock).toHaveBeenCalledTimes(6);
  });
});
