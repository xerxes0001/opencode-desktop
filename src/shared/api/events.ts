import { useEffect, useRef, type DependencyList } from 'react';
import type { EventEnvelope } from './types';

type EventListener = (event: EventEnvelope) => void;
type ResyncListener = (reason: 'connected') => void;

const listeners = new Set<EventListener>();
const resyncListeners = new Set<ResyncListener>();

export function emitServerEvent(event: EventEnvelope): void {
  for (const listener of Array.from(listeners)) {
    try {
      listener(event);
    } catch (error) {
      if (import.meta.env?.DEV) {
        console.error('[events] listener failed', event.type, error);
      }
    }
  }
}

export function emitResync(): void {
  for (const listener of Array.from(resyncListeners)) {
    try {
      listener('connected');
    } catch (error) {
      if (import.meta.env?.DEV) {
        console.error('[events] resync listener failed', error);
      }
    }
  }
}

export function subscribeEvents(listener: EventListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function subscribeEventType(type: string, listener: EventListener): () => void {
  return subscribeEvents((event) => {
    if (event.type === type) listener(event);
  });
}

export function subscribeResync(listener: ResyncListener): () => void {
  resyncListeners.add(listener);
  return () => resyncListeners.delete(listener);
}

/** Subscribe a component/feature handler to every global SSE event. */
export function useServerEvents(handler: EventListener, deps: DependencyList = []): void {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    return subscribeEvents((event) => ref.current(event));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

/** Subscribe a component/feature handler to reconnect/resync notifications. */
export function useServerResync(handler: ResyncListener, deps: DependencyList = []): void {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    return subscribeResync((reason) => ref.current(reason));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

export function eventData<T = Record<string, unknown>>(event: EventEnvelope): T {
  return (event.data ?? {}) as T;
}

export function getEventSessionId(event: EventEnvelope): string | null {
  const data = (event.data ?? {}) as Record<string, unknown>;
  if (typeof data.sessionID === 'string') return data.sessionID;
  if (typeof data.sessionId === 'string') return data.sessionId;
  if (data.session && typeof data.session === 'object' && typeof (data.session as Record<string, unknown>).id === 'string') {
    return (data.session as Record<string, unknown>).id as string;
  }
  if (typeof data.id === 'string' && (event.type.startsWith('permission.') || event.type.startsWith('form.'))) {
    return typeof data.sessionID === 'string' ? data.sessionID : null;
  }
  return null;
}
