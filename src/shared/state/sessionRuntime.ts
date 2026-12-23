import { useEffect, useMemo } from 'react';
import { api, getApiConnection } from '../api/api';
import { getEventSessionId, subscribeEvents, subscribeResync } from '../api/events';
import { ApiError, NetworkError, toAppError, type AppError } from '../api/errors';
import type {
  ActiveSessionStatus,
  EventEnvelope,
  FormInfo,
  InboxItem,
  ModelRef,
  PermissionRequest,
  PromptDelivery,
  PromptInput,
  SessionInfo,
  SessionMessage,
} from '../api/types';
import { upsertForms, upsertPermissions } from './approvals';
import { createStore, type Store } from './createStore';

export interface SessionRuntimeState {
  sessionId: string;
  session: SessionInfo | null;
  /** Chronological (oldest first) transcript messages fetched from the server. */
  messages: SessionMessage[];
  inbox: InboxItem[];
  loading: boolean;
  refreshing: boolean;
  loadingOlder: boolean;
  loaded: boolean;
  error: AppError | null;
  olderError: AppError | null;
  busy: boolean;
  activeStatus: ActiveSessionStatus | null;
  hasOlder: boolean;
  olderCursor: string | null;
  /** Live SSE events for this session since mount (bounded). Useful for B's projection. */
  streamEvents: EventEnvelope[];
  eventsVersion: number;
  hydratedAt: number | null;
  deleted: boolean;
}

export interface SessionRuntimeActions {
  reload: () => Promise<void>;
  loadOlder: () => Promise<void>;
  sendPrompt: (input: PromptInput) => Promise<InboxItem>;
  interrupt: () => Promise<{ interrupted: boolean }>;
  applyModel: (model: ModelRef) => Promise<void>;
  applyAgent: (agent: string) => Promise<void>;
  rename: (title: string) => Promise<void>;
  deleteSession: () => Promise<void>;
  retryLastPrompt: () => Promise<InboxItem>;
  updateInboxDelivery: (inboxID: string, delivery: PromptDelivery) => Promise<void>;
  deleteInboxItem: (inboxID: string) => Promise<void>;
}

interface RuntimeEntry {
  sessionId: string;
  store: Store<SessionRuntimeState>;
  refCount: number;
  unsubEvents: (() => void) | null;
  unsubResync: (() => void) | null;
  hydrateToken: number;
  olderToken: number;
  reconcileTimer: ReturnType<typeof setTimeout> | null;
}

const runtimes = new Map<string, RuntimeEntry>();
const MAX_STREAM_EVENTS = 500;

function initialState(sessionId: string): SessionRuntimeState {
  return {
    sessionId,
    session: null,
    messages: [],
    inbox: [],
    loading: false,
    refreshing: false,
    loadingOlder: false,
    loaded: false,
    error: null,
    olderError: null,
    busy: false,
    activeStatus: null,
    hasOlder: false,
    olderCursor: null,
    streamEvents: [],
    eventsVersion: 0,
    hydratedAt: null,
    deleted: false,
  };
}

function ensureRuntime(sessionId: string): RuntimeEntry {
  let entry = runtimes.get(sessionId);
  if (!entry) {
    entry = {
      sessionId,
      store: createStore<SessionRuntimeState>(initialState(sessionId)),
      refCount: 0,
      unsubEvents: null,
      unsubResync: null,
      hydrateToken: 0,
      olderToken: 0,
      reconcileTimer: null,
    };
    runtimes.set(sessionId, entry);
  }
  return entry;
}

function activeBusy(status: ActiveSessionStatus | null): boolean {
  return Boolean(status && status.type !== 'idle');
}

function scheduleReconcile(entry: RuntimeEntry, delay = 300): void {
  if (entry.refCount <= 0) return;
  if (entry.reconcileTimer) clearTimeout(entry.reconcileTimer);
  entry.reconcileTimer = setTimeout(() => {
    entry.reconcileTimer = null;
    void hydrateEntry(entry, { silent: true });
  }, delay);
}

async function hydrateEntry(entry: RuntimeEntry, options: { silent?: boolean } = {}): Promise<void> {
  const silent = Boolean(options.silent);
  const stateBefore = entry.store.getState();
  if (!getApiConnection()) {
    entry.store.setState({
      loading: false,
      refreshing: false,
      error: toAppError(new NetworkError('No server is connected. Add a server first.')),
    });
    return;
  }
  const token = ++entry.hydrateToken;
  if (silent || stateBefore.loaded) {
    entry.store.setState({ refreshing: true });
  } else {
    entry.store.setState({ loading: true, error: null });
  }
  try {
    const [session, messageResponse, inbox, permissions, forms, activeMap] = await Promise.all([
      api.getSession(entry.sessionId),
      api.getMessages(entry.sessionId, { limit: 200, order: 'desc' }),
      api.getInbox(entry.sessionId),
      api.getSessionPermissions(entry.sessionId).catch(() => [] as PermissionRequest[]),
      api.getSessionForms(entry.sessionId).catch(() => [] as FormInfo[]),
      api.getActiveSessions().catch(() => null),
    ]);
    if (token !== entry.hydrateToken) return;
    const chronological = [...messageResponse.data].reverse();
    const nextCursor = messageResponse.cursor?.next ?? null;
    const active =
      activeMap !== null ? (activeMap[entry.sessionId] ?? null) : entry.store.getState().activeStatus;
    entry.store.setState({
      session,
      messages: chronological,
      inbox: Array.isArray(inbox) ? inbox : [],
      loading: false,
      refreshing: false,
      loaded: true,
      error: null,
      busy: activeBusy(active),
      activeStatus: active,
      hasOlder: Boolean(nextCursor),
      olderCursor: nextCursor,
      hydratedAt: Date.now(),
      deleted: false,
    });
    upsertPermissions(permissions);
    upsertForms(forms);
  } catch (error) {
    if (token !== entry.hydrateToken) return;
    entry.store.setState({
      loading: false,
      refreshing: false,
      error: toAppError(error),
    });
  }
}

function appendStreamEvent(entry: RuntimeEntry, event: EventEnvelope): void {
  entry.store.setState((state) => {
    const next = [...state.streamEvents, event];
    if (next.length > MAX_STREAM_EVENTS) next.splice(0, next.length - MAX_STREAM_EVENTS);
    return { streamEvents: next, eventsVersion: state.eventsVersion + 1 };
  });
}

function patchSession(
  entry: RuntimeEntry,
  updater: (session: SessionInfo) => SessionInfo,
): void {
  entry.store.setState((state) => {
    if (!state.session) return {};
    return { session: updater(state.session) };
  });
}

function handleRuntimeEvent(entry: RuntimeEntry, event: EventEnvelope): void {
  const eventSessionId = getEventSessionId(event);
  if (eventSessionId !== entry.sessionId) return;
  appendStreamEvent(entry, event);
  const data = (event.data ?? {}) as Record<string, unknown>;

  switch (event.type) {
    case 'session.renamed': {
      if (typeof data.title === 'string') {
        const title = data.title;
        patchSession(entry, (session) => ({ ...session, title }));
      }
      break;
    }
    case 'session.model.selected': {
      if (data.model && typeof data.model === 'object') {
        const model = data.model as ModelRef;
        patchSession(entry, (session) => ({ ...session, model }));
      }
      break;
    }
    case 'session.agent.selected': {
      if (typeof data.agent === 'string') {
        const agent = data.agent;
        patchSession(entry, (session) => ({ ...session, agent }));
      }
      break;
    }
    case 'session.usage.updated': {
      patchSession(entry, (session) => ({
        ...session,
        cost: typeof data.cost === 'number' ? data.cost : session.cost,
        tokens:
          data.tokens && typeof data.tokens === 'object'
            ? (data.tokens as SessionInfo['tokens'])
            : session.tokens,
      }));
      break;
    }
    case 'session.moved': {
      patchSession(entry, (session) => ({
        ...session,
        location:
          data.location && typeof data.location === 'object'
            ? (data.location as SessionInfo['location'])
            : session.location,
        projectID: typeof data.projectID === 'string' ? data.projectID : session.projectID,
        subpath: typeof data.subpath === 'string' ? data.subpath : session.subpath,
      }));
      break;
    }
    case 'session.execution.started': {
      entry.store.setState({ busy: true, activeStatus: { type: 'running' } });
      break;
    }
    case 'session.execution.succeeded':
    case 'session.execution.failed':
    case 'session.execution.interrupted': {
      const outcome =
        event.type === 'session.execution.succeeded'
          ? 'succeeded'
          : event.type === 'session.execution.failed'
            ? 'failed'
            : 'interrupted';
      entry.store.setState({ busy: false, activeStatus: null });
      patchSession(entry, (session) => ({
        ...session,
        outcome,
        time: { ...session.time, updated: Date.now() },
      }));
      scheduleReconcile(entry, 250);
      break;
    }
    case 'session.status': {
      const status = ((data.status ?? data) as ActiveSessionStatus) ?? null;
      if (status && typeof status.type === 'string') {
        entry.store.setState({
          activeStatus: status.type === 'idle' ? null : status,
          busy: status.type !== 'idle',
        });
        if (status.type === 'idle') scheduleReconcile(entry, 250);
      }
      break;
    }
    case 'session.idle': {
      entry.store.setState({ busy: false, activeStatus: null });
      scheduleReconcile(entry, 250);
      break;
    }
    case 'session.inbox.enqueued': {
      const inboxID =
        typeof data.inboxID === 'string'
          ? data.inboxID
          : data.item && typeof (data.item as Record<string, unknown>).id === 'string'
            ? ((data.item as Record<string, unknown>).id as string)
            : null;
      const item = data.item as Record<string, unknown> | undefined;
      if (inboxID && item) {
        entry.store.setState((state) => {
          if (state.inbox.some((existing) => existing.id === inboxID)) return {};
          const nextItem: InboxItem = {
            id: inboxID,
            sessionID: entry.sessionId,
            time: { created: typeof event.created === 'number' ? event.created : Date.now() },
            type: typeof item.type === 'string' ? item.type : 'user',
            payload:
              item.payload && typeof item.payload === 'object'
                ? (item.payload as InboxItem['payload'])
                : undefined,
            delivery:
              item.delivery === 'steer' || item.delivery === 'queue'
                ? item.delivery
                : undefined,
          };
          return { inbox: [...state.inbox, nextItem] };
        });
      }
      break;
    }
    case 'session.inbox.delivered':
    case 'session.inbox.cancelled': {
      const inboxID = typeof data.inboxID === 'string' ? data.inboxID : null;
      if (inboxID) {
        entry.store.setState((state) => ({
          inbox: state.inbox.filter((item) => item.id !== inboxID),
        }));
      }
      if (event.type === 'session.inbox.delivered') scheduleReconcile(entry, 250);
      break;
    }
    case 'session.inbox.delivery.changed': {
      const inboxID = typeof data.inboxID === 'string' ? data.inboxID : null;
      const delivery = data.delivery === 'steer' || data.delivery === 'queue' ? data.delivery : null;
      if (inboxID && delivery) {
        entry.store.setState((state) => ({
          inbox: state.inbox.map((item) =>
            item.id === inboxID ? { ...item, delivery } : item,
          ),
        }));
      }
      break;
    }
    case 'session.deleted': {
      entry.store.setState({ deleted: true, busy: false, activeStatus: null });
      break;
    }
    case 'session.created': {
      scheduleReconcile(entry, 150);
      break;
    }
    default:
      break;
  }
}

function attachRuntime(entry: RuntimeEntry): void {
  if (entry.unsubEvents) return;
  entry.unsubEvents = subscribeEvents((event) => handleRuntimeEvent(entry, event));
  entry.unsubResync = subscribeResync(() => {
    void hydrateEntry(entry, { silent: entry.store.getState().loaded });
  });
}

function detachRuntime(entry: RuntimeEntry): void {
  if (entry.refCount > 0) return;
  entry.unsubEvents?.();
  entry.unsubEvents = null;
  entry.unsubResync?.();
  entry.unsubResync = null;
  if (entry.reconcileTimer) {
    clearTimeout(entry.reconcileTimer);
    entry.reconcileTimer = null;
  }
}

function retainRuntime(entry: RuntimeEntry): void {
  const wasZero = entry.refCount === 0;
  entry.refCount += 1;
  if (!wasZero) return;
  attachRuntime(entry);
  const state = entry.store.getState();
  void hydrateEntry(entry, { silent: state.loaded });
}

function releaseRuntime(entry: RuntimeEntry): void {
  entry.refCount = Math.max(0, entry.refCount - 1);
  if (entry.refCount === 0) detachRuntime(entry);
}

async function loadOlderFor(entry: RuntimeEntry): Promise<void> {
  const state = entry.store.getState();
  if (state.loadingOlder || !state.olderCursor || !getApiConnection()) return;
  const token = ++entry.olderToken;
  const cursor = state.olderCursor;
  entry.store.setState({ loadingOlder: true, olderError: null });
  try {
    const response = await api.getMessages(entry.sessionId, {
      limit: 200,
      order: 'desc',
      cursor,
    });
    if (token !== entry.olderToken) return;
    const olderChronological = [...response.data].reverse();
    const nextCursor = response.cursor?.next ?? null;
    entry.store.setState((current) => {
      const seen = new Set(current.messages.map((message) => message.id));
      const prepend = olderChronological.filter((message) => !seen.has(message.id));
      return {
        messages: [...prepend, ...current.messages],
        olderCursor: nextCursor,
        hasOlder: Boolean(nextCursor),
        loadingOlder: false,
        olderError: null,
      };
    });
  } catch (error) {
    if (token !== entry.olderToken) return;
    entry.store.setState({ loadingOlder: false, olderError: toAppError(error) });
  }
}

export async function reloadSession(sessionId: string): Promise<void> {
  const entry = ensureRuntime(sessionId);
  await hydrateEntry(entry, { silent: entry.store.getState().loaded });
}

export async function loadOlderSessionMessages(sessionId: string): Promise<void> {
  await loadOlderFor(ensureRuntime(sessionId));
}

export async function sendSessionPrompt(sessionId: string, input: PromptInput): Promise<InboxItem> {
  const item = await api.sendPrompt(sessionId, input);
  const entry = ensureRuntime(sessionId);
  if (item && typeof item.id === 'string') {
    entry.store.setState((state) => {
      if (state.inbox.some((existing) => existing.id === item.id)) return {};
      return { inbox: [...state.inbox, item] };
    });
  }
  return item;
}

export async function interruptSession(sessionId: string): Promise<{ interrupted: boolean }> {
  return api.interrupt(sessionId);
}

export async function applySessionModel(sessionId: string, model: ModelRef): Promise<void> {
  await api.setSessionModel(sessionId, model);
  const entry = ensureRuntime(sessionId);
  patchSession(entry, (session) => ({ ...session, model }));
}

export async function applySessionAgent(sessionId: string, agent: string): Promise<void> {
  await api.setSessionAgent(sessionId, agent);
  const entry = ensureRuntime(sessionId);
  patchSession(entry, (session) => ({ ...session, agent }));
}

export async function renameSessionRuntime(sessionId: string, title: string): Promise<void> {
  await api.patchSession(sessionId, { title });
  const entry = ensureRuntime(sessionId);
  patchSession(entry, (session) => ({ ...session, title }));
}

export async function deleteSessionRuntime(sessionId: string): Promise<void> {
  await api.deleteSession(sessionId);
  const entry = ensureRuntime(sessionId);
  entry.store.setState({ deleted: true, busy: false, activeStatus: null });
}

export async function updateSessionInboxDelivery(
  sessionId: string,
  inboxID: string,
  delivery: PromptDelivery,
): Promise<void> {
  await api.updateInboxItem(sessionId, inboxID, delivery);
  const entry = ensureRuntime(sessionId);
  entry.store.setState((state) => ({
    inbox: state.inbox.map((item) => (item.id === inboxID ? { ...item, delivery } : item)),
  }));
}

export async function deleteSessionInboxItem(sessionId: string, inboxID: string): Promise<void> {
  await api.deleteInboxItem(sessionId, inboxID);
  const entry = ensureRuntime(sessionId);
  entry.store.setState((state) => ({
    inbox: state.inbox.filter((item) => item.id !== inboxID),
  }));
}

export async function retryLastPrompt(sessionId: string): Promise<InboxItem> {
  const entry = ensureRuntime(sessionId);
  const state = entry.store.getState();
  const lastUser = [...state.messages].reverse().find((message) => message.type === 'user');
  if (!lastUser || lastUser.type !== 'user') {
    throw new ApiError('validation', 'There is no earlier prompt to retry.');
  }
  return sendSessionPrompt(sessionId, {
    text: lastUser.text,
    files: lastUser.files,
    delivery: 'steer',
  });
}

export function getSessionRuntimeSnapshot(sessionId: string): SessionRuntimeState {
  return ensureRuntime(sessionId).store.getState();
}

export function useSessionRuntime(sessionId: string): SessionRuntimeState & SessionRuntimeActions {
  const entry = useMemo(() => ensureRuntime(sessionId), [sessionId]);
  useEffect(() => {
    retainRuntime(entry);
    return () => releaseRuntime(entry);
  }, [entry]);
  const state = entry.store.useStore();
  const actions = useMemo<SessionRuntimeActions>(
    () => ({
      reload: () => reloadSession(sessionId),
      loadOlder: () => loadOlderSessionMessages(sessionId),
      sendPrompt: (input) => sendSessionPrompt(sessionId, input),
      interrupt: () => interruptSession(sessionId),
      applyModel: (model) => applySessionModel(sessionId, model),
      applyAgent: (agent) => applySessionAgent(sessionId, agent),
      rename: (title) => renameSessionRuntime(sessionId, title),
      deleteSession: () => deleteSessionRuntime(sessionId),
      retryLastPrompt: () => retryLastPrompt(sessionId),
      updateInboxDelivery: (inboxID, delivery) =>
        updateSessionInboxDelivery(sessionId, inboxID, delivery),
      deleteInboxItem: (inboxID) => deleteSessionInboxItem(sessionId, inboxID),
    }),
    [sessionId],
  );
  return { ...state, ...actions };
}
