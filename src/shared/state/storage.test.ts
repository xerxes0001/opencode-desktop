import { afterEach, describe, expect, it, vi } from 'vitest';
import { StorageError } from '../api/errors';
import { sessionStorage as sessionStore, storage as localStore } from './storage';

afterEach(() => {
  vi.restoreAllMocks();
  sessionStore.removeItem('ocd.storage-test');
  localStore.removeItem('ocd.storage-test');
});

describe('storage backends', () => {
  it('keeps session and local storage backends separate', () => {
    sessionStore.writeJson('ocd.storage-test', { where: 'session' });
    expect(sessionStore.readJson('ocd.storage-test', null)).toEqual({ where: 'session' });
    expect(localStore.readJson('ocd.storage-test', null)).toBeNull();
    expect(window.localStorage.getItem('ocd.storage-test')).toBeNull();
    expect(window.sessionStorage.getItem('ocd.storage-test')).not.toBeNull();

    sessionStore.remove('ocd.storage-test');
    expect(sessionStore.getItem('ocd.storage-test')).toBeNull();
  });

  it('falls back to an in-memory map when sessionStorage is unavailable', () => {
    const descriptor = Object.getOwnPropertyDescriptor(window, 'sessionStorage');
    Object.defineProperty(window, 'sessionStorage', {
      configurable: true,
      get() {
        throw new Error('sessionStorage blocked');
      },
    });
    try {
      sessionStore.writeJson('ocd.storage-test', { memory: true });
      expect(sessionStore.readJson('ocd.storage-test', null)).toEqual({ memory: true });
      expect(window.localStorage.getItem('ocd.storage-test')).toBeNull();
      sessionStore.removeItem('ocd.storage-test');
      expect(sessionStore.getItem('ocd.storage-test')).toBeNull();
    } finally {
      if (descriptor) Object.defineProperty(window, 'sessionStorage', descriptor);
    }
  });

  it('preserves StorageError behaviour on backend failures', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota exceeded');
    });
    expect(() => sessionStore.setItem('ocd.storage-test', 'value')).toThrowError(StorageError);
    expect(() => sessionStore.setItem('ocd.storage-test', 'value')).toThrow(
      "Couldn't save this on this computer.",
    );
    setItem.mockRestore();

    const removeItem = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(() => sessionStore.removeItem('ocd.storage-test')).toThrow(
      "Couldn't update saved data on this computer.",
    );
    removeItem.mockRestore();
  });
});
