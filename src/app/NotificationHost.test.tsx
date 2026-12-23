import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, setApiConnection, type EventEnvelope, type SessionInfo } from '../shared/api';
import { emitServerEvent } from '../shared/api/events';
import { updateSettings } from '../shared/state/settings';
import {
  LONG_WORK_CHECK_MS,
  LONG_WORK_MS,
  NotificationHost,
} from './NotificationHost';
import { isQuietAt } from './notifications';

const TEST_CONNECTION = {
  baseUrl: 'http://example.invalid',
  username: 'opencode',
  password: 'test-only-not-a-secret',
};

function resetNotifications(): void {
  updateSettings({
    notifications: {
      finished: true,
      questions: true,
      longWork: true,
      quietHours: false,
      quietFrom: '22:00',
      quietTo: '07:00',
    },
  });
}

function setDocumentVisibility(visible: boolean): void {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    value: visible ? 'visible' : 'hidden',
  });
  Object.defineProperty(document, 'hidden', {
    configurable: true,
    value: !visible,
  });
}

function makeSession(id: string, title: string): SessionInfo {
  return {
    id,
    projectID: 'project',
    cost: 0,
    tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
    time: { created: 1, updated: 2 },
    title,
    location: {},
  };
}

function LocationMarker() {
  const location = useLocation();
  return <div data-testid="host-route">{location.pathname}</div>;
}

function renderHost(initialPath = '/home') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <NotificationHost />
      <LocationMarker />
    </MemoryRouter>,
  );
}

function installFakeNotification(permission: NotificationPermission) {
  const instances: Array<{
    title: string;
    options?: NotificationOptions;
    onclick: (() => void) | null;
    close: ReturnType<typeof vi.fn>;
  }> = [];
  const requestPermission = vi.fn(async () => permission);
  class FakeNotification {
    static permission = permission;
    static requestPermission = requestPermission;
    title: string;
    options?: NotificationOptions;
    onclick: (() => void) | null = null;
    close = vi.fn();
    constructor(title: string, options?: NotificationOptions) {
      this.title = title;
      this.options = options;
      instances.push(this);
    }
  }
  vi.stubGlobal('Notification', FakeNotification);
  return { instances, requestPermission };
}

describe('isQuietAt', () => {
  const base = { quietHours: true, quietFrom: '22:00', quietTo: '07:00' };

  it('handles overnight ranges and disabled flags', () => {
    expect(isQuietAt(base, new Date(2026, 0, 1, 23, 0))).toBe(true);
    expect(isQuietAt(base, new Date(2026, 0, 1, 2, 0))).toBe(true);
    expect(isQuietAt(base, new Date(2026, 0, 1, 12, 0))).toBe(false);
    expect(isQuietAt({ ...base, quietTo: '23:30' }, new Date(2026, 0, 1, 23, 0))).toBe(true);
    expect(isQuietAt({ ...base, quietTo: '23:30' }, new Date(2026, 0, 1, 23, 45))).toBe(false);
    expect(isQuietAt({ ...base, quietHours: false }, new Date(2026, 0, 1, 23, 0))).toBe(false);
  });

  it('treats equal or malformed times as no quiet window', () => {
    expect(isQuietAt({ ...base, quietTo: '22:00' }, new Date(2026, 0, 1, 23, 0))).toBe(false);
    expect(isQuietAt({ ...base, quietFrom: 'nope' }, new Date(2026, 0, 1, 23, 0))).toBe(false);
  });
});

describe('NotificationHost', () => {
  beforeEach(() => {
    localStorage.clear();
    setDocumentVisibility(true);
    setApiConnection(TEST_CONNECTION);
    resetNotifications();
  });

  afterEach(() => {
    cleanup();
    setApiConnection(null);
    setDocumentVisibility(true);
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('shows an in-app attention alert for a permission arrival and dismisses it', async () => {
    renderHost();
    act(() => {
      emitPermission('perm_1', 'ses_1');
    });
    const alert = await screen.findByTestId('app-notification');
    expect(alert).toHaveTextContent('Needs your decision');
    expect(alert).toHaveTextContent('The agent is waiting for your answer.');

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    await waitFor(() => expect(screen.queryByTestId('app-notification')).not.toBeInTheDocument());
  });

  it('deduplicates repeated permission events', () => {
    renderHost();
    act(() => {
      emitPermission('perm_dup', 'ses_1');
      emitPermission('perm_dup', 'ses_1');
    });
    expect(screen.getAllByTestId('app-notification')).toHaveLength(1);
  });

  it('shows a form alert with title and session when Questions for you is on', () => {
    renderHost();
    act(() => {
      emitServerEvent({
        type: 'form.created',
        data: { form: { id: 'form_1', sessionID: 'ses_1', title: 'Pick a target', fields: [] } },
      });
    });
    expect(screen.getByTestId('app-notification')).toHaveTextContent('Needs your decision');
    expect(screen.getByTestId('app-notification')).toHaveTextContent('Pick a target');
  });

  it('suppresses question alerts when disabled, hidden or quiet', () => {
    updateSettings({ notifications: { questions: false } });
    renderHost();
    act(() => emitPermission('perm_disabled', 'ses_1'));
    expect(screen.queryByTestId('app-notification')).not.toBeInTheDocument();
    cleanup();

    resetNotifications();
    setDocumentVisibility(false);
    renderHost();
    act(() => emitPermission('perm_hidden', 'ses_1'));
    expect(screen.queryByTestId('app-notification')).not.toBeInTheDocument();
    cleanup();

    setDocumentVisibility(true);
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 0, 1, 23, 0));
    updateSettings({ notifications: { quietHours: true, quietFrom: '22:00', quietTo: '07:00' } });
    renderHost();
    act(() => emitPermission('perm_quiet', 'ses_1'));
    expect(screen.queryByTestId('app-notification')).not.toBeInTheDocument();
  });

  it('shows Finished work for another session and suppresses it for the open session', async () => {
    vi.spyOn(api, 'getSession').mockResolvedValue(makeSession('ses_other', 'Refactor parser'));
    renderHost('/home');
    act(() => {
      emitServerEvent({ type: 'session.execution.succeeded', data: { sessionID: 'ses_other' } });
    });
    const alert = await screen.findByTestId('app-notification');
    expect(alert).toHaveTextContent('Finished work');
    expect(alert).toHaveTextContent('Refactor parser');
    cleanup();

    renderHost('/session/ses_open');
    act(() => {
      emitServerEvent({ type: 'session.execution.succeeded', data: { sessionID: 'ses_open' } });
    });
    expect(screen.queryByTestId('app-notification')).not.toBeInTheDocument();
  });

  it('suppresses Finished work when disabled or hidden', async () => {
    vi.spyOn(api, 'getSession').mockResolvedValue(makeSession('ses_other', 'Refactor parser'));
    updateSettings({ notifications: { finished: false } });
    renderHost('/home');
    act(() => {
      emitServerEvent({ type: 'session.execution.succeeded', data: { sessionID: 'ses_other' } });
    });
    expect(screen.queryByTestId('app-notification')).not.toBeInTheDocument();
    cleanup();

    resetNotifications();
    setDocumentVisibility(false);
    renderHost('/home');
    act(() => {
      emitServerEvent({ type: 'session.execution.succeeded', data: { sessionID: 'ses_other' } });
    });
    expect(api.getSession).not.toHaveBeenCalled();
    expect(screen.queryByTestId('app-notification')).not.toBeInTheDocument();
  });

  it('shows one Still working alert after five minutes of continuous running', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 0, 1, 12, 0, 0));
    renderHost();
    act(() => {
      emitServerEvent({ type: 'session.execution.started', data: { sessionID: 'ses_long' } });
      vi.advanceTimersByTime(LONG_WORK_MS - LONG_WORK_CHECK_MS);
    });
    expect(screen.queryByTestId('app-notification')).not.toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(LONG_WORK_CHECK_MS);
    });
    expect(screen.getByTestId('app-notification')).toHaveTextContent('Still working');
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    act(() => {
      vi.advanceTimersByTime(LONG_WORK_CHECK_MS * 4);
    });
    expect(screen.queryByTestId('app-notification')).not.toBeInTheDocument();
  });

  it('suppresses Still working while hidden and when long work reminders are off', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 0, 1, 12, 0, 0));
    setDocumentVisibility(false);
    renderHost();
    act(() => {
      emitServerEvent({ type: 'session.execution.started', data: { sessionID: 'ses_long' } });
      vi.advanceTimersByTime(LONG_WORK_MS + LONG_WORK_CHECK_MS);
    });
    expect(screen.queryByTestId('app-notification')).not.toBeInTheDocument();
    cleanup();

    setDocumentVisibility(true);
    updateSettings({ notifications: { longWork: false } });
    renderHost();
    act(() => {
      emitServerEvent({ type: 'session.execution.started', data: { sessionID: 'ses_long_2' } });
      vi.advanceTimersByTime(LONG_WORK_MS + LONG_WORK_CHECK_MS);
    });
    expect(screen.queryByTestId('app-notification')).not.toBeInTheDocument();
  });

  it('raises a native notification when hidden with permission and opens the session on click', async () => {
    const { instances, requestPermission } = installFakeNotification('granted');
    setDocumentVisibility(false);
    vi.spyOn(api, 'getSession').mockResolvedValue(makeSession('ses_native', 'Native task'));
    const focusSpy = vi.spyOn(window, 'focus').mockImplementation(() => undefined);
    renderHost('/home');

    act(() => {
      emitServerEvent({ type: 'session.execution.succeeded', data: { sessionID: 'ses_native' } });
    });

    await waitFor(() => expect(instances).toHaveLength(1));
    expect(instances[0].title).toBe('Native task');
    expect(instances[0].options?.body).toBe('Run finished.');
    expect(screen.queryByTestId('app-notification')).not.toBeInTheDocument();
    expect(requestPermission).not.toHaveBeenCalled();

    act(() => {
      instances[0].onclick?.();
    });
    expect(focusSpy).toHaveBeenCalledTimes(1);
    expect(instances[0].close).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('host-route')).toHaveTextContent('/session/ses_native');
  });

  it('raises native notifications for permission and form requests and failed runs', async () => {
    const { instances } = installFakeNotification('granted');
    setDocumentVisibility(false);
    vi.spyOn(api, 'getSession').mockResolvedValue(makeSession('ses_native', 'Native task'));
    renderHost('/home');

    act(() => emitPermission('perm_native', 'ses_native'));
    await waitFor(() => expect(instances).toHaveLength(1));
    expect(instances[0].title).toBe('Native task');
    expect(instances[0].options?.body).toMatch(/Needs your decision: Run a command\?/);

    act(() => {
      emitServerEvent({
        type: 'form.created',
        data: { form: { id: 'form_native', sessionID: 'ses_native', title: 'Pick a target', fields: [] } },
      });
    });
    await waitFor(() => expect(instances).toHaveLength(2));
    expect(instances[1].title).toBe('Native task');
    expect(instances[1].options?.body).toBe('Form request: Pick a target');

    act(() => {
      emitServerEvent({
        type: 'session.execution.failed',
        data: { sessionID: 'ses_native', error: { message: 'Disk full\nwhile writing' } },
      });
    });
    await waitFor(() => expect(instances).toHaveLength(3));
    expect(instances[2].title).toBe('Native task');
    expect(instances[2].options?.body).toBe('Run failed: Disk full while writing');
    expect(screen.queryByTestId('app-notification')).not.toBeInTheDocument();
  });

  it('falls back to in-app alerts when permission is denied or unsupported and the visible window is unfocused', async () => {
    const { instances } = installFakeNotification('denied');
    setDocumentVisibility(true);
    vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    renderHost('/home');

    act(() => emitPermission('perm_denied', 'ses_fallback'));
    expect(await screen.findByTestId('app-notification')).toHaveTextContent('Needs your decision');
    expect(instances).toHaveLength(0);
    cleanup();

    vi.unstubAllGlobals();
    vi.stubGlobal('Notification', undefined);
    renderHost('/home');
    act(() => emitPermission('perm_unsupported', 'ses_fallback_2'));
    expect(await screen.findByTestId('app-notification')).toHaveTextContent('Needs your decision');
  });

  it('does not raise native notifications when the preference is off or during quiet hours', () => {
    const { instances } = installFakeNotification('granted');
    setDocumentVisibility(false);
    updateSettings({ notifications: { finished: false } });
    renderHost('/home');
    act(() => {
      emitServerEvent({ type: 'session.execution.succeeded', data: { sessionID: 'ses_muted' } });
    });
    expect(instances).toHaveLength(0);
    cleanup();

    resetNotifications();
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 0, 1, 23, 0));
    updateSettings({ notifications: { quietHours: true, quietFrom: '22:00', quietTo: '07:00' } });
    renderHost('/home');
    act(() => {
      emitServerEvent({ type: 'session.execution.succeeded', data: { sessionID: 'ses_quiet' } });
    });
    expect(instances).toHaveLength(0);
  });
});

function emitPermission(id: string, sessionID: string): void {
  const event: EventEnvelope = {
    type: 'permission.asked',
    data: {
      id,
      sessionID,
      action: 'bash',
      resources: ['echo hi'],
      message: 'Run a command?',
      time: { created: 1 },
    },
  };
  emitServerEvent(event);
}
