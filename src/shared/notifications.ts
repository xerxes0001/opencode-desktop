export type BrowserNotificationPermission =
  | 'granted'
  | 'denied'
  | 'default'
  | 'unsupported';

type NotificationConstructor = typeof Notification;

export function getNotificationConstructor(): NotificationConstructor | null {
  const fromWindow =
    typeof window !== 'undefined'
      ? (window as Window & { Notification?: NotificationConstructor }).Notification
      : undefined;
  const fromGlobal =
    typeof globalThis !== 'undefined'
      ? (globalThis as typeof globalThis & { Notification?: NotificationConstructor }).Notification
      : undefined;
  const candidate = typeof fromWindow === 'function' ? fromWindow : fromGlobal;
  return typeof candidate === 'function' ? candidate : null;
}

export function browserNotificationsSupported(): boolean {
  return getNotificationConstructor() !== null;
}

export function getBrowserNotificationPermission(): BrowserNotificationPermission {
  const ctor = getNotificationConstructor();
  if (!ctor) return 'unsupported';
  try {
    const permission = ctor.permission;
    if (permission === 'granted' || permission === 'denied' || permission === 'default') {
      return permission;
    }
    return 'default';
  } catch {
    return 'unsupported';
  }
}

export async function requestBrowserNotificationPermission(): Promise<BrowserNotificationPermission> {
  const ctor = getNotificationConstructor();
  if (!ctor) return 'unsupported';
  try {
    if (typeof ctor.requestPermission !== 'function') {
      return getBrowserNotificationPermission();
    }
    const result = await ctor.requestPermission();
    if (result === 'granted' || result === 'denied' || result === 'default') {
      return result;
    }
    return getBrowserNotificationPermission();
  } catch {
    return getBrowserNotificationPermission();
  }
}
