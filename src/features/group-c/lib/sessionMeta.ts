import { useEffect, useState } from 'react';
import { api } from '../../../shared/api/api';
import type { SessionInfo } from '../../../shared/api/types';
import { useSessionsStore } from '../../../shared/state/sessions';
import { basename } from '../../../shared/utils/basename';

const sessionCache = new Map<string, SessionInfo>();

export function cacheSession(session: SessionInfo): void {
  sessionCache.set(session.id, session);
}

/**
 * Resolves a session by id from the sessions store, falling back to a single
 * GET /api/session/:id for ids that are not in the loaded page. Returns null
 * while unavailable (offline, unknown id, or "global" MCP forms).
 */
export function useSessionMeta(sessionID: string | undefined | null): SessionInfo | null {
  const { sessions } = useSessionsStore();
  const listed = sessionID ? sessions.find((session) => session.id === sessionID) : undefined;
  const [fetched, setFetched] = useState<SessionInfo | null>(() =>
    sessionID ? sessionCache.get(sessionID) ?? null : null,
  );

  useEffect(() => {
    if (!sessionID || sessionID === 'global') {
      setFetched(null);
      return;
    }
    const cached = sessionCache.get(sessionID);
    if (cached) {
      setFetched(cached);
      return;
    }
    if (listed) {
      sessionCache.set(sessionID, listed);
      return;
    }
    let cancelled = false;
    api
      .getSession(sessionID)
      .then((session) => {
        sessionCache.set(sessionID, session);
        if (!cancelled) setFetched(session);
      })
      .catch(() => {
        // Unknown/unreachable session: cards fall back to the bare id.
      });
    return () => {
      cancelled = true;
    };
  }, [sessionID, listed]);

  return listed ?? fetched;
}

export function sessionProjectName(session: SessionInfo | null | undefined): string | null {
  if (!session) return null;
  const name = basename(session.location?.directory);
  return name || null;
}

export function sessionLabel(session: SessionInfo | null | undefined): string | null {
  const title = session?.title?.trim();
  return title || null;
}
