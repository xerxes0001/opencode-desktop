import { useSyncExternalStore } from 'react';

export interface Store<T> {
  getState: () => T;
  setState: (updater: Partial<T> | ((state: T) => Partial<T>)) => void;
  subscribe: (listener: () => void) => () => void;
  useStore: () => T;
}

export function createStore<T extends object>(initialState: T): Store<T> {
  let state = initialState;
  const listeners = new Set<() => void>();

  const getState = () => state;
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  const setState = (updater: Partial<T> | ((state: T) => Partial<T>)) => {
    const patch = typeof updater === 'function' ? (updater as (s: T) => Partial<T>)(state) : updater;
    const next = { ...state, ...patch };
    let changed = false;
    for (const key of Object.keys(patch) as Array<keyof T>) {
      if (!Object.is(state[key], next[key])) {
        changed = true;
        break;
      }
    }
    if (!changed) return;
    state = next;
    listeners.forEach((listener) => listener());
  };

  function useStore(): T {
    return useSyncExternalStore(subscribe, getState, getState);
  }

  return { getState, setState, subscribe, useStore };
}
