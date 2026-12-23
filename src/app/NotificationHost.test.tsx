import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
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

function renderHost(initialPath = '/home') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <NotificationHost />
    </MemoryRouter>,
  );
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
