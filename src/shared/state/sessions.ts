import { api, getApiConnection } from '../api/api';
import { subscribeEvents, subscribeResync } from '../api/events';
import { toAppError, type AppError } from '../api/errors';
import type {
  ActiveSessionStatus,
  EventEnvelope,
  ModelRef,
  SessionInfo,
  TokenUsage,
} from '../api/types';
import { createStore } from './createStore';

export interface SessionsState {
  sessions: SessionInfo[];
  active: Record<string, ActiveSessionStatus>;
  loading: boolean;
  loadingMore: boolean;
  error: AppError | null;
  cursorNext: string | null;
  query: string;
  hydrated: boolean;
}

const store = createStore<SessionsState>({
  sessions: [],
  active: {},
  loading: false,
  loadingMore: false,
  error: null,
  cursorNext: null,
  query: '',
  hydrated: false,
});

const PAGE_SIZE = 50;
let refreshToken = 0;
let moreToken = 0;
let refreshDebounce: ReturnType<typeof setTimeout> | null = null;

async function fetchFirstPage(query: string, silent: boolean): Promise<void> {
  if (!getApiConnection()) return;
  const token = ++refreshToken;
  moreToken += 1;
  store.setState((state) => ({
    loading: !silent,
    loadingMore: false,
    error: silent ? state.error : null,
  }));
  try {
    const [response, active] = await Promise.all([
      api.listSessions({
        limit: PAGE_SIZE,
        order: 'desc',
        archived: false,
        parentID: null,
        search: query || undefined,
      }),
      api.getActiveSessions().catch(() => store.getState().active),
    ]);
    if (token !== refreshToken) return;
    store.setState({
      sessions: response.data,
      cursorNext: response.cursor?.next ?? null,
      active,
      loading: false,
      loadingMore: false,
      error: null,
      hydrated: true,
    });
  } catch (error) {
    if (token !== refreshToken) return;
    store.setState({ loading: false, loadingMore: false, error: toAppError(error) });
  }
}

export async function refreshSessions(options: { silent?: boolean } = {}): Promise<void> {
  const query = store.getState().query;
  return fetchFirstPage(query, Boolean(options.silent));
}

export async function searchSessions(query: string): Promise<void> {
  const nextQuery = query.trim();
  const current = store.getState();
  if (nextQuery === current.query && current.hydrated) return;
  store.setState({
    query: nextQuery,
    sessions: [],
    cursorNext: null,
    hydrated: false,
    error: null,
  });
  return fetchFirstPage(nextQuery, false);
}

export async function loadMoreSessions(): Promise<void> {
  const state = store.getState();
  if (!getApiConnection() || state.loading || state.loadingMore || !state.cursorNext) return;
  const token = ++moreToken;
  const cursor = state.cursorNext;
  store.setState({ loadingMore: true });
  try {
    const response = await api.listSessions({
      limit: PAGE_SIZE,
      order: 'desc',
      archived: false,
      parentID: null,
      search: state.query || undefined,
      cursor,
    });
    if (token !== moreToken) return;
    store.setState((current) => {
      const seen = new Set(current.sessions.map((session) => session.id));
      const merged = [...current.sessions];
      for (const session of response.data) {
        if (!seen.has(session.id)) {
          seen.add(session.id);
          merged.push(session);
        }
      }
      return {
        sessions: merged,
        cursorNext: response.cursor?.next ?? null,
        loadingMore: false,
      };
    });
  } catch (error) {
    if (token !== moreToken) return;
    store.setState({ loadingMore: false, error: toAppError(error) });
  }
}

export async function refreshActiveSessions(): Promise<void> {
  if (!getApiConnection()) return;
  try {
    const active = await api.getActiveSessions();
    store.setState({ active });
  } catch {
    // Active map refresh is best-effort; the SSE stream and session actions remain authoritative.
  }
}

export function getSessionsSnapshot(): SessionsState {
  return store.getState();
}

function scheduleSilentRefresh(): void {
  if (refreshDebounce) clearTimeout(refreshDebounce);
  refreshDebounce = setTimeout(() => {
    refreshDebounce = null;
    void refreshSessions({ silent: true });
  }, 180);
}

function updateSession(id: string, updater: (session: SessionInfo) => SessionInfo): void {
  store.setState((state) => {
    let changed = false;
    const next = state.sessions.map((session) => {
      if (session.id !== id) return session;
      const updated = updater(session);
      if (updated !== session) changed = true;
      return updated;
    });
    return changed ? { sessions: next } : {};
  });
}

function setActive(sessionID: string, status: ActiveSessionStatus | null): void {
  store.setState((state) => {
    if (status === null) {
      if (!(sessionID in state.active)) return {};
      const next = { ...state.active };
      delete next[sessionID];
      return { active: next };
    }
    if (state.active[sessionID]?.type === status.type) return {};
    return { active: { ...state.active, [sessionID]: status } };
  });
}

function handleEvent(event: EventEnvelope): void {
  const data = (event.data ?? {}) as Record<string, unknown>;
  const sessionID =
    typeof data.sessionID === 'string'
      ? data.sessionID
      : typeof data.id === 'string' && event.type.startsWith('session.')
        ? data.id
        : null;

  switch (event.type) {
    case 'session.created': {
      scheduleSilentRefresh();
      break;
    }
    case 'session.renamed': {
      if (sessionID && typeof data.title === 'string') {
        const title = data.title;
        updateSession(sessionID, (session) =>
          session.title === title ? session : { ...session, title },
        );
      }
      break;
    }
    case 'session.deleted': {
      if (sessionID) {
        store.setState((state) => ({
          sessions: state.sessions.filter((session) => session.id !== sessionID),
          active: Object.fromEntries(
            Object.entries(state.active).filter(([id]) => id !== sessionID),
          ),
        }));
      }
      break;
    }
    case 'session.model.selected': {
      if (sessionID && data.model && typeof data.model === 'object') {
        const model = data.model as ModelRef;
        updateSession(sessionID, (session) => ({ ...session, model }));
      }
      break;
    }
    case 'session.agent.selected': {
      if (sessionID && typeof data.agent === 'string') {
        const agent = data.agent;
        updateSession(sessionID, (session) => ({ ...session, agent }));
      }
      break;
    }
    case 'session.moved': {
      if (sessionID) {
        updateSession(sessionID, (session) => ({
          ...session,
          location:
            data.location && typeof data.location === 'object'
              ? (data.location as SessionInfo['location'])
              : session.location,
          projectID: typeof data.projectID === 'string' ? data.projectID : session.projectID,
          subpath: typeof data.subpath === 'string' ? data.subpath : session.subpath,
        }));
      }
      break;
    }
    case 'session.viewed': {
      if (sessionID && typeof data.idle === 'number') {
        const idle = data.idle;
        updateSession(sessionID, (session) => ({
          ...session,
          time: { ...session.time, viewed: idle },
        }));
      }
      break;
    }
    case 'session.usage.updated': {
      if (sessionID) {
        updateSession(sessionID, (session) => ({
          ...session,
          cost: typeof data.cost === 'number' ? data.cost : session.cost,
          tokens:
            data.tokens && typeof data.tokens === 'object'
              ? (data.tokens as TokenUsage)
              : session.tokens,
        }));
      }
      break;
    }
    case 'session.execution.started': {
      if (sessionID) setActive(sessionID, { type: 'running' });
      break;
    }
    case 'session.execution.succeeded':
    case 'session.execution.failed':
    case 'session.execution.interrupted': {
      if (sessionID) {
        setActive(sessionID, null);
        const outcome =
          event.type === 'session.execution.succeeded'
            ? 'succeeded'
            : event.type === 'session.execution.failed'
              ? 'failed'
              : 'interrupted';
        updateSession(sessionID, (session) => ({
          ...session,
          outcome,
          time: { ...session.time, updated: Date.now() },
        }));
      }
      break;
    }
    case 'session.status': {
      if (!sessionID) break;
      const status = (data.status ?? data) as ActiveSessionStatus;
      if (!status || typeof status.type !== 'string') break;
      if (status.type === 'idle') setActive(sessionID, null);
      else setActive(sessionID, status);
      if (status.type === 'idle') {
        updateSession(sessionID, (session) => ({
          ...session,
          time: { ...session.time, updated: Date.now() },
        }));
      }
      break;
    }
    case 'session.idle': {
      if (sessionID) setActive(sessionID, null);
      break;
    }
    default:
      break;
  }
}

export function useSessionsStore() {
  const state = store.useStore();
  return {
    ...state,
    refresh: refreshSessions,
    loadMore: loadMoreSessions,
    search: searchSessions,
    refreshActive: refreshActiveSessions,
  };
}

export const useSessions = useSessionsStore;

subscribeEvents(handleEvent);

subscribeResync(() => {
  void refreshSessions({ silent: true });
  void refreshActiveSessions();
});
