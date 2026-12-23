import { useEffect, useState } from 'react';
import { subscribeEvents } from '../../../shared/api/events';
import {
  applyLiveEvent,
  createLiveProjection,
  EMPTY_LIVE_PROJECTION,
  eventMatchesSession,
  type LiveProjectionState,
} from './projection';

interface ProjectionEntry {
  sessionId: string;
  live: LiveProjectionState;
}

/**
 * Subscribes to the global SSE stream and projects live events for one session.
 * We keep our own listener (instead of reading the runtime's bounded event
 * buffer) so long streams never truncate deltas before projection.
 */
export function useLiveProjection(sessionId: string): LiveProjectionState {
  const [entry, setEntry] = useState<ProjectionEntry>(() => ({
    sessionId,
    live: createLiveProjection(),
  }));

  useEffect(() => {
    setEntry({ sessionId, live: createLiveProjection() });
    return subscribeEvents((event) => {
      if (!eventMatchesSession(event, sessionId)) return;
      setEntry((previous) => {
        const base = previous.sessionId === sessionId ? previous.live : createLiveProjection();
        const next = applyLiveEvent(base, event);
        if (next === base) {
          return previous.sessionId === sessionId ? previous : { sessionId, live: base };
        }
        return { sessionId, live: next };
      });
    });
  }, [sessionId]);

  return entry.sessionId === sessionId ? entry.live : EMPTY_LIVE_PROJECTION;
}
