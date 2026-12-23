import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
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
import { getSessionsSnapshot } from '../shared/state/sessions';
import { getSettingsSnapshot } from '../shared/state/settings';
import { InAppAlert } from '../shared/ui';
import { isQuietAt } from './notifications';
import styles from './app.module.css';

export const LONG_WORK_MS = 5 * 60 * 1000;
export const LONG_WORK_CHECK_MS = 15 * 1000;
const MAX_QUEUED_ALERTS = 3;

type NotificationTone = 'attention' | 'info' | 'success';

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

function canNotifyQuestions(now: Date): boolean {
  const notifications = getSettingsSnapshot().notifications;
  return notifications.questions && !isQuietAt(notifications, now) && documentIsVisible();
}

function canNotifyFinished(now: Date): boolean {
  const notifications = getSettingsSnapshot().notifications;
  return notifications.finished && !isQuietAt(notifications, now) && documentIsVisible();
}

function canNotifyLongWork(now: Date): boolean {
  const notifications = getSettingsSnapshot().notifications;
  return notifications.longWork && !isQuietAt(notifications, now) && documentIsVisible();
}

/**
 * App-level in-app attention feedback for spec §8.6. It only ever renders
 * in-app alerts (never OS notifications) and suppresses alerts when the
 * document is hidden or quiet hours are active.
 */
export function NotificationHost() {
  const location = useLocation();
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
          if (!canNotifyQuestions(now)) return;
          const title = sessionTitleFromStore(request.sessionID);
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
          if (!canNotifyQuestions(now)) return;
          const title = sessionTitleFromStore(form.sessionID);
          const formTitle = typeof form.title === 'string' && form.title.trim() ? form.title.trim() : null;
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
          if (isViewingSession(pathnameRef.current, sessionID)) return;
          if (!canNotifyFinished(now)) return;
          const knownTitle = sessionTitleFromStore(sessionID);
          if (knownTitle) {
            enqueue('success', 'Finished work', knownTitle);
            return;
          }
          void api
            .getSession(sessionID)
            .then((session: SessionInfo) => {
              if (!mountedRef.current) return;
              if (isViewingSession(pathnameRef.current, sessionID)) return;
              if (!canNotifyFinished(new Date())) return;
              const title = session.title?.trim();
              enqueue('success', 'Finished work', title || 'A reply or run completed.');
            })
            .catch(() => {
              if (!mountedRef.current) return;
              if (isViewingSession(pathnameRef.current, sessionID)) return;
              if (!canNotifyFinished(new Date())) return;
              enqueue('success', 'Finished work', 'A reply or run completed.');
            });
          break;
        }
        case 'session.execution.failed':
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
      if (!canNotifyLongWork(now)) return;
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
