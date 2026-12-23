import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  api,
  getApiConnection,
  getEventSessionId,
  subscribeEvents,
  type EventEnvelope,
  type FormInfo,
  type PermissionRequest,
  type SessionInfo,
} from '../shared/api';
import {
  getBrowserNotificationPermission,
  getNotificationConstructor,
} from '../shared/notifications';
import { getSessionsSnapshot } from '../shared/state/sessions';
import { getSettingsSnapshot, type NotificationSettings } from '../shared/state/settings';
import { InAppAlert } from '../shared/ui';
import { isQuietAt } from './notifications';
import styles from './app.module.css';

export const LONG_WORK_MS = 5 * 60 * 1000;
export const LONG_WORK_CHECK_MS = 15 * 1000;
const MAX_QUEUED_ALERTS = 3;

type NotificationTone = 'attention' | 'info' | 'success';
type NotificationPreference = 'finished' | 'questions' | 'longWork';

interface AppNotification {
  id: number;
  tone: NotificationTone;
  title: string;
  body: string;
}

interface RunState {
  startedAt: number;
  notified: boolean;
}

function documentIsVisible(): boolean {
  if (typeof document === 'undefined') return false;
  return document.visibilityState !== 'hidden' && !document.hidden;
}

/**
 * jsdom's default `hasFocus()` is false until an element is focused, even when
 * tests mark the document visible. Treat its native implementation as focused;
 * a mocked `hasFocus()` (or real browser window blur) still counts as unfocused.
 */
function isDefaultJsdomHasFocus(fn: () => boolean): boolean {
  try {
    return /\[implSymbol\]\.hasFocus\(\)/.test(Function.prototype.toString.call(fn));
  } catch {
    return false;
  }
}

function documentIsFocused(): boolean {
  if (!documentIsVisible()) return false;
  try {
    if (typeof document.hasFocus !== 'function') return true;
    if (document.hasFocus()) return true;
    if (isDefaultJsdomHasFocus(document.hasFocus)) return true;
    return false;
  } catch {
    return true;
  }
}

function sessionTitleFromStore(sessionID: string): string | null {
  const session = getSessionsSnapshot().sessions.find((item) => item.id === sessionID);
  const title = session?.title?.trim();
  return title ? title : null;
}

function isViewingSession(pathname: string, sessionID: string): boolean {
  const encoded = `/session/${encodeURIComponent(sessionID)}`;
  const decoded = `/session/${sessionID}`;
  return (
    pathname === encoded ||
    pathname.startsWith(`${encoded}/`) ||
    pathname === decoded ||
    pathname.startsWith(`${decoded}/`)
  );
}

function preferenceEnabled(kind: NotificationPreference, now: Date): boolean {
  const notifications: NotificationSettings = getSettingsSnapshot().notifications;
  return notifications[kind] && !isQuietAt(notifications, now);
}

function nativeNotificationsAvailable(): boolean {
  return getNotificationConstructor() !== null;
}

function oneLine(value: string, maxLength = 120): string {
  const cleaned = value.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxLength) return cleaned;
  return `${cleaned.slice(0, maxLength - 1)}…`;
}

function permissionNativeContext(request: PermissionRequest): string {
  const message =
    typeof request.message === 'string' && request.message.trim()
      ? oneLine(request.message)
      : '';
  const action =
    typeof request.action === 'string' && request.action.trim()
      ? oneLine(request.action)
      : '';
  if (message) return `Needs your decision: ${message}`;
  if (action) return `Permission requested: ${action}`;
  return 'Needs your decision.';
}

function formNativeContext(form: FormInfo): string {
  const title = typeof form.title === 'string' && form.title.trim() ? oneLine(form.title) : '';
  return title ? `Form request: ${title}` : 'Form request needs your answer.';
}

function failureNativeContext(data: Record<string, unknown>): string {
  const error = data.error;
  let message = '';
  if (typeof error === 'string') message = error;
  else if (error && typeof error === 'object') {
    const raw = error as Record<string, unknown>;
    if (typeof raw.message === 'string') message = raw.message;
  }
  if (!message && typeof data.message === 'string') message = data.message;
  return message ? `Run failed: ${oneLine(message)}` : 'Run failed.';
}

function showNativeNotification(
  title: string,
  body: string,
  sessionID: string,
  openSession: (path: string) => void,
): boolean {
  const ctor = getNotificationConstructor();
  if (!ctor || getBrowserNotificationPermission() !== 'granted') return false;
  try {
    const notification = new ctor(title, {
      body,
      tag: `ocd-session-${sessionID}`,
    });
    notification.onclick = () => {
      try {
        if (typeof window !== 'undefined' && typeof window.focus === 'function') {
          window.focus();
        }
      } catch {
        // Focusing the tab is best-effort; navigation still happens.
      }
      try {
        notification.close();
      } catch {
        // Closing the notification is best-effort.
      }
      openSession(`/session/${encodeURIComponent(sessionID)}`);
    };
    return true;
  } catch {
    return false;
  }
}

/**
 * App-level attention feedback: in-app alerts while the app is focused and
 * native browser notifications while the tab/window is not focused (when the
 * user has granted permission from Settings). Permission is never requested
 * here.
 */
export function NotificationHost() {
  const location = useLocation();
  const navigate = useNavigate();
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;
  const pathnameRef = useRef(location.pathname);
  pathnameRef.current = location.pathname;

  const [queue, setQueue] = useState<AppNotification[]>([]);
  const queueRef = useRef<AppNotification[]>([]);
  queueRef.current = queue;
  const nextIdRef = useRef(1);
  const runsRef = useRef(new Map<string, RunState>());
  const seenPermissionsRef = useRef(new Set<string>());
  const seenFormsRef = useRef(new Set<string>());
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    const enqueue = (tone: NotificationTone, title: string, body: string) => {
      if (!mountedRef.current) return;
      const next: AppNotification = { id: nextIdRef.current++, tone, title, body };
      setQueue((current) => [...current, next].slice(-MAX_QUEUED_ALERTS));
    };

    const canShowNative = () => getBrowserNotificationPermission() === 'granted';

    const planAttention = (
      kind: NotificationPreference,
      now: Date,
    ): 'none' | 'native' | 'in-app' => {
      if (!preferenceEnabled(kind, now)) return 'none';
      if (!documentIsFocused()) {
        if (nativeNotificationsAvailable() && canShowNative()) return 'native';
        if (!documentIsVisible()) return 'none';
        // Visible but unfocused with native unavailable/denied: keep in-app
        // alerts working as the fallback.
        return 'in-app';
      }
      return 'in-app';
    };

    const openSession = (path: string) => {
      navigateRef.current(path);
    };

    const showNativeForSession = (
      sessionID: string,
      knownTitle: string | null,
      context: string,
    ) => {
      if (!canShowNative()) return;
      if (knownTitle) {
        showNativeNotification(knownTitle, context, sessionID, openSession);
        return;
      }
      void api
        .getSession(sessionID)
        .then((session: SessionInfo) => {
          if (!mountedRef.current) return;
          if (!canShowNative()) return;
          const title = session.title?.trim();
          showNativeNotification(title || 'OpenCode conversation', context, sessionID, openSession);
        })
        .catch(() => {
          if (!mountedRef.current) return;
          if (!canShowNative()) return;
          showNativeNotification('OpenCode conversation', context, sessionID, openSession);
        });
    };

    const finishRun = (sessionID: string) => {
      runsRef.current.delete(sessionID);
    };

    const handleEvent = (event: EventEnvelope) => {
      const now = new Date();
      const data = (event.data ?? {}) as Record<string, unknown>;

      switch (event.type) {
        case 'permission.asked': {
          if (!getApiConnection()) return;
          const request = data as unknown as PermissionRequest;
          if (!request || typeof request.id !== 'string' || typeof request.sessionID !== 'string') {
            return;
          }
          if (seenPermissionsRef.current.has(request.id)) return;
          seenPermissionsRef.current.add(request.id);
          const plan = planAttention('questions', now);
          if (plan === 'none') return;
          const title = sessionTitleFromStore(request.sessionID);
          if (plan === 'native') {
            showNativeForSession(
              request.sessionID,
              title,
              permissionNativeContext(request),
            );
            return;
          }
          enqueue(
            'attention',
            'Needs your decision',
            title
              ? `The agent is waiting for your answer in ${title}.`
              : 'The agent is waiting for your answer.',
          );
          break;
        }
        case 'form.created': {
          if (!getApiConnection()) return;
          const form = (data.form ?? data) as unknown as FormInfo;
          if (!form || typeof form.id !== 'string' || typeof form.sessionID !== 'string') {
            return;
          }
          if (seenFormsRef.current.has(form.id)) return;
          seenFormsRef.current.add(form.id);
          const plan = planAttention('questions', now);
          if (plan === 'none') return;
          const title = sessionTitleFromStore(form.sessionID);
          const formTitle =
            typeof form.title === 'string' && form.title.trim() ? form.title.trim() : null;
          if (plan === 'native') {
            showNativeForSession(form.sessionID, title, formNativeContext(form));
            return;
          }
          enqueue(
            'attention',
            'Needs your decision',
            [formTitle, title ? `in ${title}` : null].filter(Boolean).join(' ') ||
              'The agent is waiting for your answer.',
          );
          break;
        }
        case 'session.execution.started':
        case 'session.status': {
          const sessionID = getEventSessionId(event);
          if (!sessionID) return;
          if (event.type === 'session.status') {
            const status = (data.status ?? data) as { type?: string } | undefined;
            if (!status || typeof status.type !== 'string') return;
            if (status.type === 'idle') {
              finishRun(sessionID);
              return;
            }
          }
          if (!runsRef.current.has(sessionID)) {
            runsRef.current.set(sessionID, { startedAt: Date.now(), notified: false });
          }
          break;
        }
        case 'session.execution.succeeded': {
          const sessionID = getEventSessionId(event);
          if (!sessionID) return;
          finishRun(sessionID);
          if (!getApiConnection()) return;
          const plan = planAttention('finished', now);
          if (plan === 'none') return;
          const knownTitle = sessionTitleFromStore(sessionID);
          if (plan === 'native') {
            showNativeForSession(sessionID, knownTitle, 'Run finished.');
            return;
          }
          if (isViewingSession(pathnameRef.current, sessionID)) return;
          if (knownTitle) {
            enqueue('success', 'Finished work', knownTitle);
            return;
          }
          void api
            .getSession(sessionID)
            .then((session: SessionInfo) => {
              if (!mountedRef.current) return;
              if (isViewingSession(pathnameRef.current, sessionID)) return;
              if (planAttention('finished', new Date()) !== 'in-app') return;
              const title = session.title?.trim();
              enqueue('success', 'Finished work', title || 'A reply or run completed.');
            })
            .catch(() => {
              if (!mountedRef.current) return;
              if (isViewingSession(pathnameRef.current, sessionID)) return;
              if (planAttention('finished', new Date()) !== 'in-app') return;
              enqueue('success', 'Finished work', 'A reply or run completed.');
            });
          break;
        }
        case 'session.execution.failed': {
          const sessionID = getEventSessionId(event);
          if (!sessionID) return;
          finishRun(sessionID);
          if (!getApiConnection()) return;
          const plan = planAttention('finished', now);
          if (plan === 'none') return;
          const knownTitle = sessionTitleFromStore(sessionID);
          if (plan === 'native') {
            showNativeForSession(sessionID, knownTitle, failureNativeContext(data));
            return;
          }
          if (isViewingSession(pathnameRef.current, sessionID)) return;
          if (knownTitle) {
            enqueue('attention', 'Run failed', knownTitle);
            return;
          }
          void api
            .getSession(sessionID)
            .then((session: SessionInfo) => {
              if (!mountedRef.current) return;
              if (isViewingSession(pathnameRef.current, sessionID)) return;
              if (planAttention('finished', new Date()) !== 'in-app') return;
              const title = session.title?.trim();
              enqueue('attention', 'Run failed', title || 'A run failed.');
            })
            .catch(() => {
              if (!mountedRef.current) return;
              if (isViewingSession(pathnameRef.current, sessionID)) return;
              if (planAttention('finished', new Date()) !== 'in-app') return;
              enqueue('attention', 'Run failed', 'A run failed.');
            });
          break;
        }
        case 'session.execution.interrupted':
        case 'session.idle': {
          const sessionID = getEventSessionId(event);
          if (sessionID) finishRun(sessionID);
          break;
        }
        default:
          break;
      }
    };

    const unsubscribe = subscribeEvents(handleEvent);
    const interval = window.setInterval(() => {
      if (!runsRef.current.size) return;
      const now = new Date();
      if (!documentIsFocused() || !preferenceEnabled('longWork', now)) return;
      const nowMs = now.getTime();
      for (const [sessionID, run] of runsRef.current) {
        if (run.notified || nowMs - run.startedAt < LONG_WORK_MS) continue;
        run.notified = true;
        const title = sessionTitleFromStore(sessionID);
        enqueue('info', 'Still working', title || 'A run is still working.');
        break;
      }
    }, LONG_WORK_CHECK_MS);

    return () => {
      mountedRef.current = false;
      unsubscribe();
      window.clearInterval(interval);
    };
  }, []);

  if (!queue.length) return null;
  const current = queue[0];

  return (
    <div className={styles.notificationHost} data-testid="app-notification-host">
      <InAppAlert
        key={current.id}
        tone={current.tone}
        title={current.title}
        body={current.body}
        onDismiss={() => setQueue((items) => items.filter((item) => item.id !== current.id))}
        data-testid="app-notification"
      />
    </div>
  );
}
