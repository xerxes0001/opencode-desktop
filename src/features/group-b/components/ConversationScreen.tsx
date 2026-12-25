import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { api, getApiConnection } from '../../../shared/api/api';
import { toAppError, type AppError } from '../../../shared/api/errors';
import { subscribeEvents } from '../../../shared/api/events';
import type {
  EventEnvelope,
  FormInfo,
  InboxItem,
  PermissionRequest,
  PromptDelivery,
  PromptFileAttachment,
} from '../../../shared/api/types';
import {
  getApprovalsSnapshot,
  openFormSheet,
  openPermissionSheet,
  upsertForms,
  upsertPermissions,
  useApprovals,
} from '../../../shared/state/approvals';
import { useConnection } from '../../../shared/state/connection';
import {
  draftStorageNotice,
  sanitizePromptFiles,
  type DraftStorageFailure,
  type DraftStorageResult,
} from '../../../shared/state/drafts';
import { openModelPicker } from '../../../shared/state/modelPicker';
import { useSessionRuntime } from '../../../shared/state/sessionRuntime';
import { useSettings } from '../../../shared/state/settings';
import { toast } from '../../../shared/state/toast';
import {
  Button,
  EmptyState,
  Icon,
  IconButton,
  Notice,
  Skeleton,
  Spinner,
} from '../../../shared/ui';
import { basename } from '../../../shared/utils/basename';
import { cn } from '../../../shared/utils/cn';
import { newId } from '../../../shared/utils/id';
import { FormRequestCard, PermissionCard } from '../../group-c';
import { ConversationComposer } from './ConversationComposer';
import {
  ConversationActionsSheet,
  DeleteConversationDialog,
  RenameConversationDialog,
} from './ConversationOverlays';
import { PendingSends, inboxItemText } from './PendingSends';
import { Transcript } from './Transcript';
import styles from './conversation.module.css';
import {
  addOfflineQueueItem,
  clearSessionDraft,
  getSessionDraft,
  getSessionDraftAttachments,
  getSessionOfflineQueue,
  removeOfflineQueueItem,
  resetFailedOfflineQueueItems,
  saveSessionDraft,
  updateOfflineQueueItem,
  type OfflineQueueItem,
} from '../state/drafts';
import {
  buildTranscriptItems,
  formatErrorDetails,
  normalizePromptFiles,
  type TranscriptItem,
} from '../state/projection';
import { useLiveProjection } from '../state/useLiveProjection';

const MAX_ATTACHMENTS = 5;
const AUTO_OPEN_DELAY_MS = 150;

function isNotFoundError(error: AppError | null): boolean {
  if (!error) return false;
  return (
    error.status === 404 ||
    error.code === 'SessionNotFoundError' ||
    error.code === 'SessionNotFound'
  );
}

function appErrorDetails(error: AppError | null): string | undefined {
  if (!error) return undefined;
  const lines: string[] = [];
  if (error.status !== undefined) lines.push(`HTTP ${error.status}`);
  if (error.code) lines.push(`Code: ${error.code}`);
  if (error.details) lines.push(error.details);
  return lines.length ? lines.join('\n') : undefined;
}

function sendErrorDetails(error: AppError): string | undefined {
  const lines: string[] = [];
  if (error.status !== undefined) lines.push(`HTTP ${error.status}`);
  if (error.code) lines.push(`Code: ${error.code}`);
  if (error.details) lines.push(error.details);
  return lines.length ? lines.join('\n') : undefined;
}

function firstPromptSnippet(items: TranscriptItem[]): string {
  const firstUser = items.find(
    (item): item is Extract<TranscriptItem, { kind: 'user' }> =>
      item.kind === 'user' && item.text.trim().length > 0,
  );
  if (!firstUser) return '';
  const line = firstUser.text.trim().split(/\r?\n/)[0]?.trim() ?? '';
  if (!line) return '';
  return line.length > 80 ? `${line.slice(0, 80)}…` : line;
}

function deriveTitle(sessionTitle: string | undefined, items: TranscriptItem[]): string {
  const trimmed = sessionTitle?.trim();
  if (trimmed) return trimmed;
  const snippet = firstPromptSnippet(items);
  return snippet || 'New conversation';
}

function hasStreamingBlocks(items: TranscriptItem[]): boolean {
  return items.some(
    (item) => item.kind === 'assistant' && item.streaming,
  );
}

function formatModelLabel(model: { id: string; variant?: string | null } | undefined | null): string {
  if (!model?.id) return '';
  return model.variant ? `${model.id} · ${model.variant}` : model.id;
}

function parseDraftStorageFailure(value: unknown): DraftStorageFailure | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  if (raw.ok !== false) return null;
  if (raw.reason !== 'too-large' && raw.reason !== 'storage-error') return null;
  return {
    ok: false,
    reason: raw.reason,
    bytes: typeof raw.bytes === 'number' ? raw.bytes : 0,
    limitBytes: typeof raw.limitBytes === 'number' ? raw.limitBytes : 0,
  };
}

function parsePendingDraft(value: unknown): { text: string; files: PromptFileAttachment[] } | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  return {
    text: typeof raw.text === 'string' ? raw.text : '',
    files: sanitizePromptFiles(raw.files),
  };
}

export function ConversationScreen() {
  const { id: rawId } = useParams<{ id: string }>();
  const sessionId = rawId ?? '';
  const navigate = useNavigate();
  const location = useLocation();
  const settings = useSettings();
  const { status: connectionStatus } = useConnection();
  const { permissions, forms } = useApprovals();

  const locationState = (
    location.state && typeof location.state === 'object' ? location.state : null
  ) as {
    focusComposer?: boolean;
    focusTool?: unknown;
    promptError?: unknown;
    pendingDraft?: unknown;
    draftStorageError?: unknown;
  } | null;
  const routePendingDraft = parsePendingDraft(locationState?.pendingDraft);
  const routeDraftStorageError = parseDraftStorageFailure(locationState?.draftStorageError);

  const {
    session,
    messages,
    inbox,
    loaded,
    loading,
    refreshing,
    error,
    olderError,
    loadingOlder,
    busy,
    hydratedAt,
    deleted,
    hasOlder,
    reload,
    loadOlder,
    sendPrompt: sendPromptRequest,
    interrupt: interruptRequest,
    rename: renameRequest,
    deleteSession: deleteSessionRequest,
    retryLastPrompt,
    updateInboxDelivery,
    deleteInboxItem,
  } = useSessionRuntime(sessionId);

  const live = useLiveProjection(sessionId);
  const items = useMemo(
    () => buildTranscriptItems(messages, live, { hydratedAt }),
    [messages, live, hydratedAt],
  );

  const isBusy = Boolean(busy || live.running);
  const isOffline = connectionStatus === 'offline';
  const isStale = loaded && (isOffline || connectionStatus === 'unauthorized' || connectionStatus === 'connecting');

  /* ------------------------------------------------------------------ */
  /* Refs mirrored for async work                                        */
  /* ------------------------------------------------------------------ */

  const sessionRef = useRef(sessionId);
  sessionRef.current = sessionId;
  const mountedRef = useRef(true);
  const draftRef = useRef('');
  const connectionStatusRef = useRef(connectionStatus);
  connectionStatusRef.current = connectionStatus;
  const loadedRef = useRef(loaded);
  loadedRef.current = loaded;
  const isBusyRef = useRef(isBusy);
  isBusyRef.current = isBusy;
  const queueBlockedRef = useRef(false);
  const sendPromptRef = useRef(sendPromptRequest);
  sendPromptRef.current = sendPromptRequest;
  const reloadRef = useRef(reload);
  reloadRef.current = reload;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  /* ------------------------------------------------------------------ */
  /* Drafts, attachments, local queue, screen reset                      */
  /* ------------------------------------------------------------------ */

  const pendingDraftSessionRef = useRef<string | null>(routePendingDraft ? sessionId : null);
  const [draft, setDraftState] = useState(() =>
    routePendingDraft ? routePendingDraft.text : getSessionDraft(sessionId),
  );
  draftRef.current = draft;
  const [attachments, setAttachments] = useState<PromptFileAttachment[]>(() =>
    routePendingDraft ? routePendingDraft.files : getSessionDraftAttachments(sessionId),
  );
  const attachmentsRef = useRef<PromptFileAttachment[]>(attachments);
  attachmentsRef.current = attachments;
  const [draftStorageError, setDraftStorageError] = useState<DraftStorageFailure | null>(
    routeDraftStorageError,
  );
  const [offlineQueue, setOfflineQueue] = useState<OfflineQueueItem[]>(() =>
    getSessionOfflineQueue(sessionId),
  );
  const [queueBlocked, setQueueBlockedState] = useState(false);
  queueBlockedRef.current = queueBlocked;

  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const [sendError, setSendError] = useState<AppError | null>(null);
  const [promptError, setPromptError] = useState<string | null>(null);
  const [stopping, setStopping] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [continuing, setContinuing] = useState(false);

  const [actionsOpen, setActionsOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const [focusRequest, setFocusRequest] = useState(0);
  const [changesCount, setChangesCount] = useState(0);
  const [showJump, setShowJump] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [focusTick, setFocusTick] = useState(0);

  useEffect(() => {
    if (pendingDraftSessionRef.current === sessionId) {
      // Keep the in-memory fallback passed from a failed first-prompt transfer.
    } else {
      pendingDraftSessionRef.current = null;
      const nextText = getSessionDraft(sessionId);
      const nextFiles = getSessionDraftAttachments(sessionId);
      draftRef.current = nextText;
      attachmentsRef.current = nextFiles;
      setDraftState(nextText);
      setAttachments(nextFiles);
      setDraftStorageError(null);
    }
    setSendError(null);
    setPromptError(null);
    setOfflineQueue(getSessionOfflineQueue(sessionId));
    setQueueBlockedState(false);
    queueBlockedRef.current = false;
    sendingRef.current = false;
    setSending(false);
    setStopping(false);
    setRetrying(false);
    setContinuing(false);
    setActionsOpen(false);
    setRenameOpen(false);
    setDeleteOpen(false);
    setShowJump(false);
    setChangesCount(0);
    followRef.current = true;
    loadOlderTriggeredRef.current = false;
    anchorRef.current = null;
  }, [sessionId]);

  const applyDraftStorageResult = (result: DraftStorageResult) => {
    setDraftStorageError(result.ok ? null : result);
  };

  const updateDraftAndAttachments = (
    nextText: string,
    nextFiles: PromptFileAttachment[],
    persist = true,
  ) => {
    draftRef.current = nextText;
    attachmentsRef.current = nextFiles;
    setDraftState(nextText);
    setAttachments(nextFiles);
    if (persist) {
      applyDraftStorageResult(saveSessionDraft(sessionId, nextText, nextFiles));
    }
  };

  const handleDraftChange = (value: string) => {
    updateDraftAndAttachments(value, attachmentsRef.current);
  };

  const handleAddFiles = (files: PromptFileAttachment[]) => {
    updateDraftAndAttachments(
      draftRef.current,
      [...attachmentsRef.current, ...files].slice(0, MAX_ATTACHMENTS),
    );
  };

  const handleRemoveAttachment = (index: number) => {
    updateDraftAndAttachments(
      draftRef.current,
      attachmentsRef.current.filter((_, itemIndex) => itemIndex !== index),
    );
  };

  /* ------------------------------------------------------------------ */
  /* Route state: focus composer and focus tool                          */
  /* ------------------------------------------------------------------ */

  useEffect(() => {
    if (locationState?.focusComposer) {
      setFocusRequest((value) => value + 1);
    }
  }, [location.key, locationState?.focusComposer]);

  useEffect(() => {
    setPromptError(
      typeof locationState?.promptError === 'string' && locationState.promptError.trim()
        ? locationState.promptError
        : null,
    );
  }, [location.key, locationState?.promptError]);

  const focusTool = useMemo(() => {
    const fromQuery = new URLSearchParams(location.search).get('focusTool');
    if (fromQuery) return fromQuery;
    return typeof locationState?.focusTool === 'string' ? locationState.focusTool : '';
  }, [location.search, locationState?.focusTool]);

  /* ------------------------------------------------------------------ */
  /* Approvals                                                           */
  /* ------------------------------------------------------------------ */

  const pendingPermissions = useMemo(
    () => Object.values(permissions).filter((request) => request?.sessionID === sessionId),
    [permissions, sessionId],
  );
  const pendingForms = useMemo(
    () => Object.values(forms).filter((form) => form?.sessionID === sessionId),
    [forms, sessionId],
  );
  const pendingCount = pendingPermissions.length + pendingForms.length;

  const autoOpenSeenRef = useRef<Set<string>>(new Set());
  const autoOpenTimersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);

  useEffect(() => {
    if (!sessionId) return undefined;
    const scheduleAutoOpen = (requestId: string, kind: 'permission' | 'form') => {
      if (autoOpenSeenRef.current.has(requestId)) return;
      autoOpenSeenRef.current.add(requestId);
      const timer = setTimeout(() => {
        if (!mountedRef.current || sessionRef.current !== sessionId) return;
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
        const snapshot = getApprovalsSnapshot();
        if (snapshot.sheet !== null) return;
        if (kind === 'permission') {
          const request = snapshot.permissions[requestId];
          if (request && request.sessionID === sessionId) {
            openPermissionSheet(request, 'chat');
          }
        } else {
          const form = snapshot.forms[requestId];
          if (form && form.sessionID === sessionId) {
            openFormSheet(form, 'chat');
          }
        }
      }, AUTO_OPEN_DELAY_MS);
      autoOpenTimersRef.current.push(timer);
    };

    const unsubscribe = subscribeEvents((event: EventEnvelope) => {
      const data = (event.data ?? {}) as Record<string, unknown>;
      if (event.type === 'permission.asked') {
        const candidate = (
          data.request && typeof data.request === 'object' ? data.request : data
        ) as unknown as PermissionRequest;
        if (
          candidate &&
          typeof candidate.id === 'string' &&
          candidate.sessionID === sessionId
        ) {
          upsertPermissions([candidate]);
          scheduleAutoOpen(candidate.id, 'permission');
        }
        return;
      }
      if (event.type === 'form.created') {
        const candidate = (
          data.form && typeof data.form === 'object' ? data.form : data
        ) as unknown as FormInfo;
        if (
          candidate &&
          typeof candidate.id === 'string' &&
          candidate.sessionID === sessionId
        ) {
          upsertForms([candidate]);
          scheduleAutoOpen(candidate.id, 'form');
        }
      }
    });

    return () => {
      unsubscribe();
      for (const timer of autoOpenTimersRef.current) clearTimeout(timer);
      autoOpenTimersRef.current = [];
    };
  }, [sessionId]);

  const handlePendingPillClick = () => {
    if (pendingPermissions.length === 1 && pendingForms.length === 0) {
      openPermissionSheet(pendingPermissions[0], 'chat');
      return;
    }
    if (pendingForms.length === 1 && pendingPermissions.length === 0) {
      openFormSheet(pendingForms[0], 'chat');
      return;
    }
    navigate('/requests');
  };

  /* ------------------------------------------------------------------ */
  /* Viewed marker and changes badge                                     */
  /* ------------------------------------------------------------------ */

  const viewedSessionRef = useRef<string | null>(null);
  useEffect(() => {
    if (!loaded || !session || !sessionId) return;
    if (connectionStatus === 'offline' || connectionStatus === 'unauthorized') return;
    if (!getApiConnection()) return;
    if (viewedSessionRef.current === sessionId) return;
    viewedSessionRef.current = sessionId;
    void api.markSessionViewed(sessionId).catch(() => {
      // Best-effort marker; failures must not disrupt reading.
    });
  }, [loaded, session, sessionId, connectionStatus]);

  useEffect(() => {
    if (!loaded || !session || !sessionId) return;
    if (connectionStatus === 'offline' || connectionStatus === 'unauthorized') return;
    if (!getApiConnection()) return;
    let cancelled = false;
    api
      .getSessionDiff(sessionId)
      .then((diff) => {
        if (cancelled) return;
        setChangesCount(Array.isArray(diff) ? diff.length : 0);
      })
      .catch(() => {
        // Badge is best-effort; the Changes screen owns its own error state.
      });
    return () => {
      cancelled = true;
    };
  }, [loaded, session, sessionId, hydratedAt, connectionStatus]);

  /* ------------------------------------------------------------------ */
  /* Deleted session handling                                            */
  /* ------------------------------------------------------------------ */

  const deletedHandledRef = useRef(false);
  useEffect(() => {
    deletedHandledRef.current = false;
  }, [sessionId]);

  useEffect(() => {
    if (!deleted || deletedHandledRef.current) return;
    deletedHandledRef.current = true;
    toast({ message: 'Conversation deleted.' });
    navigate('/home', { replace: true });
  }, [deleted, navigate]);

  /* ------------------------------------------------------------------ */
  /* Clock for durations/countdowns                                      */
  /* ------------------------------------------------------------------ */

  const hasActivity = isBusy || Boolean(live.retry) || hasStreamingBlocks(items);
  useEffect(() => {
    setNow(Date.now());
    if (!hasActivity) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [hasActivity]);

  /* ------------------------------------------------------------------ */
  /* Sending, offline queue, retry/continue/stop                         */
  /* ------------------------------------------------------------------ */

  const clearDraftState = () => {
    draftRef.current = '';
    attachmentsRef.current = [];
    setDraftState('');
    setAttachments([]);
    setDraftStorageError(null);
    clearSessionDraft(sessionId);
  };

  const handleSend = async (delivery?: PromptDelivery) => {
    if (sendingRef.current) return;
    const rawText = draftRef.current;
    const trimmed = rawText.trim();
    const sentAttachments = attachmentsRef.current;
    const files = sentAttachments.length ? sentAttachments : undefined;
    const targetSession = sessionId;
    if (!trimmed && !files?.length) return;
    setSendError(null);
    setPromptError(null);

    if (connectionStatusRef.current === 'offline') {
      const item: OfflineQueueItem = {
        id: newId('msg'),
        text: trimmed,
        files,
        createdAt: Date.now(),
        status: 'queued',
      };
      const next = addOfflineQueueItem(sessionId, item);
      setOfflineQueue(next);
      clearDraftState();
      return;
    }

    sendingRef.current = true;
    setSending(true);
    try {
      await sendPromptRequest({
        id: newId('msg'),
        text: trimmed,
        files,
        delivery: delivery ?? (isBusyRef.current ? 'steer' : undefined),
      });
      // The composer stays editable while the POST is in flight, so only clear the draft that
      // was actually sent. Anything typed, attached or switched to meanwhile stays put.
      if (
        sessionRef.current === targetSession &&
        draftRef.current.trim() === trimmed &&
        attachmentsRef.current === sentAttachments
      ) {
        clearDraftState();
      }
      forceFollowRef.current = true;
    } catch (cause) {
      const app = toAppError(cause);
      if (app.status === 409) {
        clearDraftState();
        setSendError(null);
        toast({ message: 'Already delivered' });
        void reloadRef.current();
      } else if (app.status === 404) {
        setSendError(app);
        void reloadRef.current();
      } else {
        setSendError(app);
      }
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  const handleRetrySend = () => {
    void handleSend(isBusyRef.current ? 'steer' : undefined);
  };

  const handleStop = async () => {
    if (stopping) return;
    setStopping(true);
    try {
      const result = await interruptRequest();
      if (!result?.interrupted) {
        toast({ message: 'Nothing to stop right now.' });
        void reloadRef.current();
      }
    } catch (cause) {
      const app = toAppError(cause);
      if (app.status === 404) {
        void reloadRef.current();
        return;
      }
      toast({
        message: app.message || 'Couldn’t stop the run.',
        tone: 'attention',
      });
    } finally {
      setStopping(false);
    }
  };

  const retryingRef = useRef(false);
  const continuingRef = useRef(false);

  const handleRetry = async () => {
    if (retryingRef.current || continuingRef.current) return;
    retryingRef.current = true;
    setRetrying(true);
    try {
      await retryLastPrompt();
      forceFollowRef.current = true;
    } catch (cause) {
      const app = toAppError(cause);
      if (app.status === 404) {
        void reloadRef.current();
        return;
      }
      toast({
        message: app.message || 'Couldn’t retry the reply.',
        tone: 'attention',
      });
    } finally {
      retryingRef.current = false;
      setRetrying(false);
    }
  };

  const handleContinue = async () => {
    if (retryingRef.current || continuingRef.current) return;
    continuingRef.current = true;
    setContinuing(true);
    try {
      await sendPromptRequest({ text: 'Continue', delivery: 'steer' });
      forceFollowRef.current = true;
    } catch (cause) {
      const app = toAppError(cause);
      if (app.status === 404) {
        void reloadRef.current();
        return;
      }
      toast({
        message: app.message || 'Couldn’t continue the reply.',
        tone: 'attention',
      });
    } finally {
      continuingRef.current = false;
      setContinuing(false);
    }
  };

  const handleSwitchModel = () => {
    openModelPicker({
      mode: 'switch',
      sessionId,
      onApplied: () => {
        void handleRetry();
      },
    });
  };

  const failedActions = {
    retrying,
    continuing,
    onRetry: () => {
      void handleRetry();
    },
    onContinue: () => {
      void handleContinue();
    },
    onSwitchModel: handleSwitchModel,
  };

  /* ------------------------------------------------------------------ */
  /* Offline queue flush                                                 */
  /* ------------------------------------------------------------------ */

  const flushingRef = useRef(false);
  const previousConnectionRef = useRef(connectionStatus);

  useEffect(() => {
    const previous = previousConnectionRef.current;
    previousConnectionRef.current = connectionStatus;
    if (connectionStatus === 'online' && previous !== 'online') {
      const reset = resetFailedOfflineQueueItems(sessionId);
      setOfflineQueue(reset);
      setQueueBlockedState(false);
      queueBlockedRef.current = false;
    }
  }, [connectionStatus, sessionId]);

  const flushOfflineQueue = async () => {
    if (flushingRef.current) return;
    const targetSession = sessionId;
    const canFlush = () =>
      mountedRef.current &&
      sessionRef.current === targetSession &&
      connectionStatusRef.current === 'online' &&
      loadedRef.current &&
      !isBusyRef.current &&
      !queueBlockedRef.current;
    if (!canFlush()) return;
    flushingRef.current = true;
    try {
      while (canFlush()) {
        const queue = getSessionOfflineQueue(targetSession);
        const item = queue.find((entry) => entry.status === 'queued');
        if (!item) break;
        try {
          await sendPromptRef.current({
            id: item.id,
            text: item.text,
            files: item.files,
            delivery: 'steer',
          });
          const next = removeOfflineQueueItem(targetSession, item.id);
          if (sessionRef.current === targetSession) {
            setOfflineQueue(next);
            forceFollowRef.current = true;
          }
        } catch (cause) {
          const app = toAppError(cause);
          if (app.status === 409) {
            const next = removeOfflineQueueItem(targetSession, item.id);
            if (sessionRef.current === targetSession) setOfflineQueue(next);
            continue;
          }
          if (app.status === 404) {
            if (sessionRef.current === targetSession) void reloadRef.current();
            break;
          }
          const next = updateOfflineQueueItem(targetSession, item.id, {
            status: 'failed',
          });
          if (sessionRef.current === targetSession) {
            setOfflineQueue(next);
            setQueueBlockedState(true);
            queueBlockedRef.current = true;
            toast({
              message: 'Couldn’t send a queued message.',
              tone: 'attention',
            });
          }
          break;
        }
      }
    } finally {
      flushingRef.current = false;
    }
  };

  useEffect(() => {
    if (
      connectionStatus === 'online' &&
      loaded &&
      !isBusy &&
      !queueBlocked &&
      offlineQueue.some((item) => item.status === 'queued')
    ) {
      void flushOfflineQueue();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connectionStatus, loaded, isBusy, queueBlocked, offlineQueue, sessionId]);

  /* ------------------------------------------------------------------ */
  /* Pending sends strip actions                                         */
  /* ------------------------------------------------------------------ */

  const handleEditLocal = (item: OfflineQueueItem) => {
    const trimmed = item.text.trim();
    const nextDraft = trimmed
      ? draftRef.current.trim()
        ? `${draftRef.current.replace(/\s+$/, '')}\n${trimmed}`
        : trimmed
      : draftRef.current;
    const merged = [...attachmentsRef.current];
    if (item.files?.length) {
      for (const file of item.files) {
        if (merged.length >= MAX_ATTACHMENTS) break;
        if (!merged.some((existing) => existing.uri === file.uri && existing.name === file.name)) {
          merged.push(file);
        }
      }
    }
    updateDraftAndAttachments(nextDraft, merged);
    const next = removeOfflineQueueItem(sessionId, item.id);
    setOfflineQueue(next);
    if (!next.some((entry) => entry.status === 'failed')) {
      setQueueBlockedState(false);
      queueBlockedRef.current = false;
    }
    setSendError(null);
  };

  const handleDiscardLocal = (item: OfflineQueueItem) => {
    const next = removeOfflineQueueItem(sessionId, item.id);
    setOfflineQueue(next);
    if (!next.some((entry) => entry.status === 'failed')) {
      setQueueBlockedState(false);
      queueBlockedRef.current = false;
    }
  };

  const handleToggleDelivery = async (
    item: InboxItem,
    delivery: PromptDelivery,
  ): Promise<boolean> => {
    try {
      await updateInboxDelivery(item.id, delivery);
      return true;
    } catch (cause) {
      const app = toAppError(cause);
      if (app.status === 409) {
        toast({ message: 'Already delivered' });
        void reloadRef.current();
        return false;
      }
      if (app.status === 404) {
        void reloadRef.current();
        return false;
      }
      toast({
        message: app.message || 'Couldn’t update this message.',
        tone: 'attention',
      });
      return false;
    }
  };

  const handleCancelInbox = async (item: InboxItem): Promise<boolean> => {
    try {
      await deleteInboxItem(item.id);
      if (item.type === 'user' && !draftRef.current.trim()) {
        const text = inboxItemText(item);
        if (text) {
          const payload = (
            item.payload && typeof item.payload === 'object' ? item.payload : {}
          ) as Record<string, unknown>;
          const files = normalizePromptFiles(payload.files);
          const nextFiles = files.length
            ? [...attachmentsRef.current, ...files].slice(0, MAX_ATTACHMENTS)
            : attachmentsRef.current;
          updateDraftAndAttachments(text, nextFiles);
        }
      }
      return true;
    } catch (cause) {
      const app = toAppError(cause);
      if (app.status === 409) {
        toast({ message: 'Already delivered' });
        void reloadRef.current();
        return false;
      }
      if (app.status === 404) {
        void reloadRef.current();
        return false;
      }
      toast({
        message: app.message || 'Couldn’t cancel this message.',
        tone: 'attention',
      });
      return false;
    }
  };

  /* ------------------------------------------------------------------ */
  /* Scrolling, jump pill, older pages and focus-tool                    */
  /* ------------------------------------------------------------------ */

  const scrollRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<{ height: number; top: number } | null>(null);
  const followRef = useRef(true);
  const loadOlderTriggeredRef = useRef(false);
  const forceFollowRef = useRef(false);

  const handleLoadOlder = useCallback(async () => {
    if (loadingOlder) return;
    const node = scrollRef.current;
    if (node) {
      anchorRef.current = { height: node.scrollHeight, top: node.scrollTop };
    }
    try {
      await loadOlder();
    } catch {
      // Runtime stores olderError and the inline notice offers Retry.
    }
  }, [loadingOlder, loadOlder]);

  const handleScroll = () => {
    const node = scrollRef.current;
    if (!node) return;
    const distance = node.scrollHeight - node.scrollTop - node.clientHeight;
    followRef.current = distance <= 80;
    setShowJump(distance > 240);
    if (anchorRef.current) return;
    if (node.scrollTop <= 80) {
      if (
        !loadOlderTriggeredRef.current &&
        hasOlder &&
        !loadingOlder &&
        !olderError
      ) {
        loadOlderTriggeredRef.current = true;
        void handleLoadOlder();
      }
    } else if (node.scrollTop > 120) {
      loadOlderTriggeredRef.current = false;
    }
  };

  const handleJumpLatest = () => {
    followRef.current = true;
    setShowJump(false);
    const node = scrollRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  };

  const initialLoading = !loaded && !error && !deleted;
  const isNotFound = isNotFoundError(error) || deleted;
  const showOpenError = !loaded && !isNotFound && Boolean(error);

  useLayoutEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    const anchor = anchorRef.current;
    if (anchor) {
      if (loadingOlder) return;
      const delta = node.scrollHeight - anchor.height;
      if (delta > 0) node.scrollTop = anchor.top + delta;
      anchorRef.current = null;
      return;
    }
    if (initialLoading || loadingOlder) return;
    if (forceFollowRef.current) {
      forceFollowRef.current = false;
      followRef.current = true;
      node.scrollTop = node.scrollHeight;
      setShowJump((current) => (current ? false : current));
      return;
    }
    const distance = node.scrollHeight - node.scrollTop - node.clientHeight;
    if (!(followRef.current || distance <= 80)) return;
    if (typeof window !== 'undefined' && typeof window.getSelection === 'function') {
      const selection = window.getSelection();
      if (
        selection &&
        !selection.isCollapsed &&
        selection.anchorNode &&
        node.contains(selection.anchorNode)
      ) {
        return;
      }
    }
    node.scrollTop = node.scrollHeight;
    setShowJump((current) => (current ? false : current));
  }, [items, loadingOlder, initialLoading, inbox.length, pendingCount]);

  const focusHandledRef = useRef<string | null>(null);
  const focusAttemptsRef = useRef(0);
  const focusFlashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focusExpandTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    focusHandledRef.current = null;
    focusAttemptsRef.current = 0;
    if (focusExpandTimerRef.current) {
      clearTimeout(focusExpandTimerRef.current);
      focusExpandTimerRef.current = null;
    }
  }, [focusTool, sessionId]);

  useEffect(() => {
    if (!focusTool || !loaded || focusHandledRef.current === focusTool) return;
    const root = scrollRef.current;
    if (!root) return;
    const cards = Array.from(root.querySelectorAll<HTMLElement>('[data-tool-id]'));
    const target = cards.find((element) => element.dataset.toolId === focusTool);
    if (!target) {
      const groupHeaders = Array.from(
        root.querySelectorAll<HTMLElement>('[data-tool-ids]'),
      );
      const groupHeader = groupHeaders.find((element) =>
        (element.dataset.toolIds ?? '').split(/\s+/).includes(focusTool),
      );
      if (groupHeader) {
        groupHeader.click();
        if (focusExpandTimerRef.current) clearTimeout(focusExpandTimerRef.current);
        focusExpandTimerRef.current = setTimeout(() => {
          setFocusTick((value) => value + 1);
        }, 0);
        return;
      }
      if (
        hasOlder &&
        !loadingOlder &&
        !olderError &&
        focusAttemptsRef.current < 10
      ) {
        focusAttemptsRef.current += 1;
        void handleLoadOlder();
      }
      return;
    }
    focusHandledRef.current = focusTool;
    if (typeof target.scrollIntoView === 'function') {
      try {
        target.scrollIntoView({
          block: 'center',
          behavior: settings.reduceMotion ? 'auto' : 'smooth',
        });
      } catch {
        target.scrollIntoView();
      }
    } else {
      const rootRect = root.getBoundingClientRect?.();
      const targetRect = target.getBoundingClientRect?.();
      if (rootRect && targetRect) {
        root.scrollTop +=
          targetRect.top - rootRect.top - root.clientHeight / 2 + target.clientHeight / 2;
      }
    }
    target.setAttribute('data-tool-flash', 'true');
    if (focusFlashTimerRef.current) clearTimeout(focusFlashTimerRef.current);
    focusFlashTimerRef.current = setTimeout(() => {
      target.removeAttribute('data-tool-flash');
    }, 300);
  }, [
    focusTool,
    focusTick,
    loaded,
    items,
    hasOlder,
    loadingOlder,
    olderError,
    handleLoadOlder,
    settings.reduceMotion,
  ]);

  useEffect(
    () => () => {
      if (focusFlashTimerRef.current) clearTimeout(focusFlashTimerRef.current);
      if (focusExpandTimerRef.current) clearTimeout(focusExpandTimerRef.current);
    },
    [],
  );

  /* ------------------------------------------------------------------ */
  /* Header and navigation                                               */
  /* ------------------------------------------------------------------ */

  const title = deriveTitle(session?.title, items);
  const projectName = basename(session?.location?.directory);
  const modelLabel = formatModelLabel(session?.model);
  const supporting = [projectName, session?.agent?.trim(), modelLabel]
    .filter((part): part is string => Boolean(part))
    .join(' · ');
  const composerModelLabel = modelLabel || 'Server default';

  const handleBack = () => {
    if (location.key && location.key !== 'default') {
      navigate(-1);
    } else {
      navigate('/home');
    }
  };

  const handleModelClick = () => {
    openModelPicker({ mode: 'session', sessionId });
  };

  const openActions = () => setActionsOpen(true);

  /* ------------------------------------------------------------------ */
  /* Full-screen states                                                  */
  /* ------------------------------------------------------------------ */

  if (isNotFound) {
    return (
      <div className={styles.chatScreen} data-testid="chat-screen">
        <div className={styles.stateScreen} data-testid="chat-not-found">
          <div className={styles.stateInner}>
            <EmptyState
              icon="message"
              title="Conversation not found"
              body="It may have been deleted on the server."
              action={
                <Button
                  variant="primary"
                  size="md"
                  leadingIcon="arrowLeft"
                  onClick={() => navigate('/home')}
                  data-testid="chat-not-found-back"
                >
                  Back to conversations
                </Button>
              }
            />
          </div>
        </div>
      </div>
    );
  }

  if (showOpenError) {
    return (
      <div className={styles.chatScreen} data-testid="chat-screen">
        <div className={styles.stateScreen} data-testid="chat-open-error">
          <div className={styles.stateInner}>
            <Notice
              tone="attention"
              title="Couldn’t open this conversation."
              message={error?.message}
              details={appErrorDetails(error)}
              action={
                <div className={styles.failedActions}>
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={loading || refreshing}
                    disabled={loading || refreshing}
                    onClick={() => void reload()}
                    data-testid="chat-open-retry"
                  >
                    Retry
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => navigate('/home')}
                    data-testid="chat-open-back"
                  >
                    Back
                  </Button>
                </div>
              }
            />
          </div>
        </div>
      </div>
    );
  }

  /* ------------------------------------------------------------------ */
  /* Main screen                                                         */
  /* ------------------------------------------------------------------ */

  const renderHeader = () => {
    if (initialLoading) {
      return (
        <header className={styles.chatHeader} data-testid="chat-header">
          <IconButton
            icon="arrowLeft"
            aria-label="Back"
            onClick={handleBack}
            data-testid="chat-back"
          />
          <Skeleton
            height={40}
            width={40}
            className={styles.headerSkeletonIcon}
          />
          <div className={styles.headerSkeletonMain}>
            <Skeleton
              height={18}
              width="48%"
              className={styles.headerSkeletonTitle}
            />
            <Skeleton
              height={12}
              width="28%"
              className={styles.headerSkeletonSupporting}
            />
          </div>
          <Skeleton
            height={40}
            width={40}
            className={styles.headerSkeletonAction}
          />
        </header>
      );
    }

    return (
      <header className={styles.chatHeader} data-testid="chat-header">
        <IconButton
          icon="arrowLeft"
          aria-label="Back"
          onClick={handleBack}
          data-testid="chat-back"
        />
        <div className={styles.chatHeaderMain}>
          <h1 className={styles.chatTitle} title={title} data-testid="chat-title">
            {title}
          </h1>
          {supporting && (
            <div
              className={styles.chatSupporting}
              title={supporting}
              data-testid="chat-supporting"
            >
              {supporting}
            </div>
          )}
        </div>
        <div className={styles.chatHeaderActions}>
          {pendingCount > 0 && (
            <button
              type="button"
              className={styles.pendingPill}
              onClick={handlePendingPillClick}
              data-testid="chat-pending-pill"
            >
              <Icon name="shield" size={16} />
              <span>
                {pendingCount} waiting
              </span>
            </button>
          )}
          <IconButton
            icon="fileDiff"
            aria-label="Changes"
            className={styles.chatChangesButton}
            badge={changesCount > 0 ? changesCount : undefined}
            onClick={() => navigate(`/session/${sessionId}/changes`)}
            data-testid="chat-changes-button"
          />
          <IconButton
            icon="more"
            aria-label="Conversation actions"
            onClick={openActions}
            data-testid="chat-menu"
          />
        </div>
      </header>
    );
  };

  const renderLoadingTranscript = () => (
    <div className={styles.transcriptSkeleton} data-testid="chat-loading-skeleton">
      <Skeleton rows={4} />
    </div>
  );

  const renderOlderArea = () => {
    if (loadingOlder) {
      return (
        <div
          className={styles.loadingOlderRow}
          role="status"
          data-testid="chat-loading-older"
        >
          <Spinner size={16} />
          <span>Loading older messages…</span>
        </div>
      );
    }
    if (olderError) {
      return (
        <Notice
          tone="attention"
          className={styles.olderErrorNotice}
          message="Couldn’t load older messages."
          details={formatErrorDetails({ message: olderError.message }) ?? appErrorDetails(olderError)}
          action={
            <Button
              variant="secondary"
              size="sm"
              loading={loadingOlder}
              onClick={() => void handleLoadOlder()}
              data-testid="chat-older-retry"
            >
              Retry
            </Button>
          }
          data-testid="chat-older-error"
        />
      );
    }
    return null;
  };

  const renderRefreshNotice = () => {
    if (
      !loaded ||
      !error ||
      isNotFoundError(error) ||
      connectionStatus === 'offline' ||
      connectionStatus === 'unauthorized'
    ) {
      return null;
    }
    return (
      <Notice
        tone="attention"
        className={styles.refreshNotice}
        message="Couldn’t refresh this conversation."
        details={appErrorDetails(error)}
        action={
          <Button
            variant="secondary"
            size="sm"
            loading={refreshing}
            disabled={refreshing}
            onClick={() => void reload()}
            data-testid="chat-refresh-retry"
          >
            Retry
          </Button>
        }
        data-testid="chat-refresh-notice"
      />
    );
  };

  const renderInlineApprovals = () => {
    if (pendingCount === 0) return null;
    return (
      <div className={styles.inlineApprovals} data-testid="chat-inline-approvals">
        {pendingPermissions.map((request) => (
          <PermissionCard
            key={request.id}
            request={request}
            variant="compact"
            context="chat"
            testIdPrefix="chat-permission-card"
          />
        ))}
        {pendingForms.map((form) => (
          <FormRequestCard
            key={form.id}
            form={form}
            testIdPrefix="form-request-card"
          />
        ))}
      </div>
    );
  };

  const showEmpty =
    !initialLoading &&
    loaded &&
    items.length === 0 &&
    pendingCount === 0 &&
    !isBusy;

  const hasQueuedOrInbox = offlineQueue.length > 0 || inbox.length > 0;

  return (
    <div
      className={styles.chatScreen}
      data-testid="chat-screen"
      data-stale={isStale ? 'true' : undefined}
    >
      <div className={styles.headerOuter}>{renderHeader()}</div>

      <div className={styles.transcriptArea}>
        <div
          className={styles.transcriptScroll}
          ref={scrollRef}
          onScroll={handleScroll}
          data-testid="chat-transcript"
        >
          <div
            className={cn(styles.transcriptColumn, isStale && styles.staleContent)}
            data-stale={isStale ? 'true' : undefined}
          >
            {initialLoading ? (
              renderLoadingTranscript()
            ) : (
              <>
                {renderOlderArea()}
                {renderRefreshNotice()}
                {showEmpty ? (
                  <div className={styles.emptyChat}>
                    <EmptyState
                      icon="message"
                      title="Start the conversation"
                      body={`Ask OpenCode to inspect, change, or explain something in ${
                        projectName || 'this project'
                      }.`}
                      data-testid="chat-empty"
                    />
                  </div>
                ) : (
                  <>
                    <Transcript
                      items={items}
                      now={now}
                      isBusy={isBusy}
                      liveRetry={live.retry}
                      failedActions={failedActions}
                      wrapperClassName={styles.transcriptList}
                      itemClassName={styles.transcriptItem}
                    />
                    {renderInlineApprovals()}
                  </>
                )}
              </>
            )}
          </div>
        </div>
        {showJump && !initialLoading && (
          <button
            type="button"
            className={styles.jumpPill}
            onClick={handleJumpLatest}
            data-testid="chat-jump-latest"
          >
            <Icon name="arrowDown" size={16} />
            <span>Jump to latest</span>
          </button>
        )}
      </div>

      <div className={styles.composerArea} data-testid="chat-composer-area">
        <div className={styles.composerColumn}>
          {hasQueuedOrInbox && (
            <PendingSends
              localItems={offlineQueue}
              inboxItems={inbox}
              onEditLocal={handleEditLocal}
              onDiscardLocal={handleDiscardLocal}
              onToggleDelivery={handleToggleDelivery}
              onCancelInbox={handleCancelInbox}
            />
          )}
          {draftStorageError && (
            <Notice
              tone="attention"
              {...draftStorageNotice(draftStorageError)}
              data-testid="chat-draft-storage-notice"
            />
          )}
          {(promptError || sendError) && (
            <Notice
              tone="attention"
              title={promptError ?? 'Couldn’t send this message.'}
              message={
                !promptError && sendError?.message &&
                sendError.message !== 'Couldn’t send this message.'
                  ? sendError.message
                  : undefined
              }
              details={!promptError && sendError ? sendErrorDetails(sendError) : undefined}
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  loading={sending}
                  disabled={sending}
                  onClick={handleRetrySend}
                  data-testid="chat-send-retry"
                >
                  Retry
                </Button>
              }
              data-testid={promptError ? 'chat-prompt-error' : 'chat-send-error'}
            />
          )}
          <ConversationComposer
            value={draft}
            onChange={handleDraftChange}
            onSend={(delivery) => void handleSend(delivery)}
            busy={isBusy}
            onStop={() => void handleStop()}
            stopping={stopping}
            sending={sending}
            disabled={initialLoading}
            offline={isOffline || connectionStatus === 'unauthorized'}
            placeholder={initialLoading ? 'Loading conversation…' : 'Ask OpenCode…'}
            attachments={attachments}
            onAddFiles={handleAddFiles}
            onRemoveAttachment={handleRemoveAttachment}
            approvalsCount={pendingCount}
            modelLabel={composerModelLabel}
            onModelClick={handleModelClick}
            focusRequest={focusRequest}
          />
        </div>
      </div>

      <ConversationActionsSheet
        open={actionsOpen}
        title={title}
        onClose={() => setActionsOpen(false)}
        onRename={() => {
          setActionsOpen(false);
          setRenameOpen(true);
        }}
        onChanges={() => {
          setActionsOpen(false);
          navigate(`/session/${sessionId}/changes`);
        }}
        onDelete={() => {
          setActionsOpen(false);
          setDeleteOpen(true);
        }}
      />
      <RenameConversationDialog
        open={renameOpen}
        initialTitle={title}
        onClose={() => setRenameOpen(false)}
        onRename={(nextTitle) => renameRequest(nextTitle)}
      />
      <DeleteConversationDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onDelete={async () => {
          await deleteSessionRequest();
        }}
      />
    </div>
  );
}
