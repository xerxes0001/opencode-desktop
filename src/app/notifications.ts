import type { NotificationSettings } from '../shared/state/settings';

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isValidQuietTime(value: string): boolean {
  return TIME_PATTERN.test(value);
}

function timeToMinutes(value: string): number | null {
  if (!TIME_PATTERN.test(value)) return null;
  const [hours, minutes] = value.split(':').map((part) => Number.parseInt(part, 10));
  return hours * 60 + minutes;
}

/**
 * True when `now` falls inside enabled quiet hours. Equal or invalid times are
 * treated as no quiet window, matching the Notifications screen validation.
 */
export function isQuietAt(
  notifications: Pick<NotificationSettings, 'quietHours' | 'quietFrom' | 'quietTo'>,
  now: Date = new Date(),
): boolean {
  if (!notifications.quietHours) return false;
  const start = timeToMinutes(notifications.quietFrom);
  const end = timeToMinutes(notifications.quietTo);
  if (start === null || end === null || start === end) return false;
  const current = now.getHours() * 60 + now.getMinutes();
  if (start < end) return current >= start && current < end;
  return current >= start || current < end;
}
