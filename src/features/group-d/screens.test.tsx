import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentInfo, ModelInfo } from '../../shared/api/types';
import { getSettingsSnapshot, updateSettings } from '../../shared/state/settings';
import { ToastHost } from '../../shared/ui';
import {
  AboutScreen,
  AgentSettingsScreen,
  AppearanceScreen,
  ConversationSettingsScreen,
  NotificationsScreen,
  SettingsHubScreen,
  ThisAppScreen,
  VoiceScreen,
} from './index';

const mocks = vi.hoisted(() => ({
  listAgents: vi.fn(),
  listModels: vi.fn(),
}));

vi.mock('../../shared/api/api', () => ({
  api: {
    listAgents: mocks.listAgents,
    listModels: mocks.listModels,
  },
  setApiConnection: vi.fn(),
  getApiConnection: () => ({ baseUrl: 'http://example.invalid', username: 'opencode', password: 'test-only-not-a-secret' }),
}));

function LocationMarker() {
  const location = useLocation();
  return <div data-testid="route-marker">{location.pathname}</div>;
}

function renderScreen(element: React.ReactNode, route: string) {
  return render(
    <MemoryRouter initialEntries={[route]}>
      <Routes>
        <Route path={route} element={element} />
        <Route path="*" element={<LocationMarker />} />
      </Routes>
      <ToastHost />
    </MemoryRouter>,
  );
}

function resetSettings() {
  updateSettings({
    mode: 'auto',
    theme: 'graphite',
    textSize: 'default',
    reduceMotion: false,
    defaultModel: null,
    defaultAgent: null,
    showReasoning: true,
    sendWithEnter: true,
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

const AGENTS: AgentInfo[] = [
  { id: 'build', name: 'Build', description: 'Works on your code and runs tools.', mode: 'primary' },
  { id: 'plan', name: 'Plan', description: 'Plans before making changes.', mode: 'primary' },
  { id: 'compaction', hidden: true },
  { id: 'title', hidden: true },
];

const MODELS: ModelInfo[] = [
  {
    id: 'big-pickle',
    modelID: 'big-pickle',
    providerID: 'opencode',
    name: 'Big Pickle',
    variants: [],
    cost: [{ input: 0, output: 0 }],
    enabled: true,
    status: 'active',
  } as ModelInfo,
];

beforeEach(() => {
  vi.clearAllMocks();
  resetSettings();
  mocks.listAgents.mockResolvedValue(AGENTS);
  mocks.listModels.mockResolvedValue(MODELS);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Settings hub', () => {
  it('renders the five main rows with honest subtitles and navigates', async () => {
    const user = userEvent.setup();
    renderScreen(<SettingsHubScreen />, '/settings');

    expect(screen.getByTestId('settings-hub')).toBeInTheDocument();
    expect(screen.getByTestId('settings-row-server')).toHaveTextContent('No server · Not checked');
    expect(screen.getByTestId('settings-row-agent')).toHaveTextContent('Server default');
    expect(screen.getByTestId('settings-row-conversations')).toHaveTextContent('Server default');
    expect(screen.getByTestId('settings-row-app')).toHaveTextContent('Appearance, notifications, voice');
    expect(screen.getByTestId('settings-row-help')).toHaveTextContent('About and diagnostics');
    expect(screen.queryByTestId('settings-row-voice')).not.toBeInTheDocument();
    expect(screen.getByTestId('settings-shortcuts')).toHaveTextContent('Enter / Shift+Enter');
    expect(screen.getByTestId('settings-shortcuts')).toHaveTextContent('Ctrl/⌘+Enter');
    expect(screen.getByTestId('settings-shortcuts')).toHaveTextContent('Ctrl/⌘+K');

    await user.click(screen.getByTestId('settings-row-agent'));
    expect(screen.getByTestId('route-marker')).toHaveTextContent('/settings/agent');
  });

  it('filters rows live including nested destinations, with an empty state', async () => {
    renderScreen(<SettingsHubScreen />, '/settings');
    const search = screen.getByTestId('settings-search');

    fireEvent.change(search, { target: { value: 'voice' } });
    expect(screen.getByTestId('settings-row-voice')).toBeInTheDocument();
    expect(screen.queryByTestId('settings-row-server')).not.toBeInTheDocument();

    fireEvent.change(search, { target: { value: 'zzzz' } });
    expect(screen.getByText('No settings match ‘zzzz’.')).toBeInTheDocument();

    fireEvent.change(search, { target: { value: '' } });
    expect(screen.getByTestId('settings-row-server')).toBeInTheDocument();
  });
});

describe('Agent settings', () => {
  it('loads visible agents, selects and persists the default', async () => {
    const user = userEvent.setup();
    renderScreen(<AgentSettingsScreen />, '/settings/agent');

    const planRow = await screen.findByTestId('agent-option-plan');
    expect(screen.getByTestId('agent-option-build')).toBeInTheDocument();
    expect(screen.queryByTestId('agent-option-compaction')).not.toBeInTheDocument();

    await user.click(planRow);
    expect(getSettingsSnapshot().defaultAgent).toBe('plan');

    await user.click(screen.getByTestId('agent-option-server-default'));
    expect(getSettingsSnapshot().defaultAgent).toBeNull();
  });

  it('shows an error with retry but keeps Server default selectable', async () => {
    mocks.listAgents.mockRejectedValueOnce(new Error('offline'));
    renderScreen(<AgentSettingsScreen />, '/settings/agent');

    expect(await screen.findByText('Couldn’t load agents.')).toBeInTheDocument();
    expect(screen.getByTestId('agent-settings-retry')).toBeInTheDocument();
    expect(screen.getByTestId('agent-option-server-default')).toBeInTheDocument();
  });

  it('clears a stored agent that no longer exists on the server', async () => {
    updateSettings({ defaultAgent: 'ghost-agent' });
    renderScreen(<AgentSettingsScreen />, '/settings/agent');

    await screen.findByTestId('agent-option-build');
    await waitFor(() => expect(getSettingsSnapshot().defaultAgent).toBeNull());
    expect(screen.getByText(/isn’t available on this server/)).toBeInTheDocument();
  });
});

describe('Conversation settings', () => {
  it('shows the saved default model label and persists toggles', async () => {
    const user = userEvent.setup();
    updateSettings({ defaultModel: { id: 'big-pickle', providerID: 'opencode', variant: 'max' } });
    renderScreen(<ConversationSettingsScreen />, '/settings/conversations');

    await waitFor(() => {
      expect(screen.getByTestId('conversation-default-model')).toHaveTextContent('Big Pickle · Max');
    });
    expect(screen.getByTestId('conversation-default-agent')).toHaveTextContent('Server default');

    const reasoning = screen.getByTestId('conversation-show-reasoning');
    expect(reasoning).toHaveAttribute('aria-checked', 'true');
    await user.click(reasoning);
    expect(getSettingsSnapshot().showReasoning).toBe(false);

    const sendWithEnter = screen.getByTestId('conversation-send-with-enter');
    await user.click(sendWithEnter);
    expect(getSettingsSnapshot().sendWithEnter).toBe(false);
    expect(screen.getByText('Press Ctrl/⌘+Enter to send.')).toBeInTheDocument();
  });
});

describe('This app + About', () => {
  it('links to appearance/notifications/voice/about', async () => {
    const user = userEvent.setup();
    renderScreen(<ThisAppScreen />, '/settings/app');
    await user.click(screen.getByTestId('this-app-row-appearance'));
    expect(screen.getByTestId('route-marker')).toHaveTextContent('/settings/appearance');
  });

  it('shows honest diagnostics without credentials', () => {
    renderScreen(<AboutScreen />, '/settings/about');
    expect(screen.getByTestId('about-screen')).toBeInTheDocument();
    expect(screen.getByText('OpenCode Desktop')).toBeInTheDocument();
    expect(screen.getByText(/Version 0\.1\.0/)).toBeInTheDocument();
    expect(screen.getByText('Browser')).toBeInTheDocument();
    expect(screen.getByText(/only sent to the server you configured/)).toBeInTheDocument();
  });
});

describe('Appearance', () => {
  it('shows Graphite selected by default and applies selectable theme packs', async () => {
    const user = userEvent.setup();
    renderScreen(<AppearanceScreen />, '/settings/appearance');
    expect(screen.getByTestId('appearance-screen')).toBeInTheDocument();
    expect(screen.getByTestId('appearance-tab-colours')).toBeInTheDocument();
    expect(screen.getByTestId('theme-card-graphite')).toHaveAttribute('aria-pressed', 'true');
    const nord = screen.getByTestId('theme-card-nord');
    expect(nord).not.toBeDisabled();
    expect(nord).toHaveTextContent('Nord');
    expect(nord.querySelector('[data-theme-preview="nord"]')).toHaveAttribute(
      'data-mode-preview',
      'dark',
    );

    await user.click(nord);
    expect(getSettingsSnapshot().theme).toBe('nord');
    expect(document.documentElement.dataset.theme).toBe('nord');
    expect(screen.getByTestId('theme-card-nord')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('theme-card-graphite')).toHaveAttribute('aria-pressed', 'false');
  });

  it('applies mode, text size and reduce motion immediately', async () => {
    const user = userEvent.setup();
    renderScreen(<AppearanceScreen />, '/settings/appearance');

    await user.click(screen.getByTestId('appearance-mode-dark'));
    expect(getSettingsSnapshot().mode).toBe('dark');
    expect(document.documentElement.dataset.mode).toBe('dark');

    await user.click(screen.getByTestId('appearance-tab-text-motion'));
    await user.click(screen.getByTestId('appearance-text-size-large'));
    expect(getSettingsSnapshot().textSize).toBe('large');

    await user.click(screen.getByTestId('appearance-reduce-motion'));
    expect(getSettingsSnapshot().reduceMotion).toBe(true);
    expect(document.documentElement.dataset.reduceMotion).toBe('true');
  });

  it('lists all 31 theme packs in the sheet, selects one, and closes', async () => {
    const user = userEvent.setup();
    renderScreen(<AppearanceScreen />, '/settings/appearance');
    await user.click(screen.getByTestId('appearance-see-all-themes'));
    expect(await screen.findByTestId('appearance-themes-sheet')).toBeInTheDocument();
    expect(screen.getByText(/Choose from 31 theme packs/)).toBeInTheDocument();
    expect(screen.getAllByTestId(/^appearance-theme-row-/)).toHaveLength(31);
    expect(screen.getByTestId('appearance-theme-row-dynamic')).not.toBeDisabled();
    expect(screen.getByTestId('appearance-theme-row-graphite')).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    const closeButtons = screen.getAllByRole('button', { name: 'Close' });
    await user.click(closeButtons[closeButtons.length - 1]);
    await waitFor(() => expect(screen.queryByTestId('appearance-themes-sheet')).not.toBeInTheDocument());

    await user.click(screen.getByTestId('appearance-see-all-themes'));
    const dynamic = await screen.findByTestId('appearance-theme-row-dynamic');
    await user.click(dynamic);
    await waitFor(() =>
      expect(screen.queryByTestId('appearance-themes-sheet')).not.toBeInTheDocument(),
    );
    expect(getSettingsSnapshot().theme).toBe('dynamic');
    expect(document.documentElement.dataset.theme).toBe('dynamic');
  });

  it('shows Solid selected and deferred styles disabled', async () => {
    const user = userEvent.setup();
    renderScreen(<AppearanceScreen />, '/settings/appearance');
    await user.click(screen.getByTestId('appearance-tab-style'));
    expect(screen.getByTestId('appearance-style-solid')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('appearance-style-glass')).toBeDisabled();
    expect(screen.getByTestId('appearance-style-glass')).toHaveTextContent('Not in this build');
  });
});

describe('Notifications', () => {
  it('persists switches immediately', async () => {
    const user = userEvent.setup();
    renderScreen(<NotificationsScreen />, '/settings/notifications');
    expect(screen.getByTestId('notifications-screen')).toBeInTheDocument();

    await user.click(screen.getByTestId('notification-finished'));
    expect(getSettingsSnapshot().notifications.finished).toBe(false);
    await user.click(screen.getByTestId('notification-questions'));
    expect(getSettingsSnapshot().notifications.questions).toBe(false);
    await user.click(screen.getByTestId('notification-long-work'));
    expect(getSettingsSnapshot().notifications.longWork).toBe(false);
  });

  it('reveals quiet hours fields, validates equal times and persists valid times', async () => {
    const user = userEvent.setup();
    renderScreen(<NotificationsScreen />, '/settings/notifications');
    await user.click(screen.getByTestId('notification-quiet-hours'));

    const from = await screen.findByTestId('quiet-from');
    const to = screen.getByTestId('quiet-to');
    expect(from).toHaveValue('22:00');
    expect(to).toHaveValue('07:00');

    fireEvent.change(from, { target: { value: '21:30' } });
    expect(getSettingsSnapshot().notifications.quietFrom).toBe('21:30');

    fireEvent.change(from, { target: { value: '07:00' } });
    expect(await screen.findByText(/Choose a different end time/)).toBeInTheDocument();
  });

  it('shows a real in-app test alert and dismisses it', async () => {
    const user = userEvent.setup();
    renderScreen(<NotificationsScreen />, '/settings/notifications');
    await user.click(screen.getByTestId('notification-test'));

    expect(await screen.findByText('Test notification')).toBeInTheDocument();
    expect(screen.getByText('In-app alerts are working.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Dismiss' }));
    await waitFor(() => expect(screen.queryByText('Test notification')).not.toBeInTheDocument());
  });

  it('states honestly when browser notifications are unsupported', () => {
    vi.stubGlobal('Notification', undefined);
    renderScreen(<NotificationsScreen />, '/settings/notifications');
    expect(screen.getByTestId('notification-permission-status')).toHaveTextContent(
      'This browser doesn’t support system notifications. In-app alerts still work.',
    );
    expect(screen.queryByTestId('notification-enable-os')).not.toBeInTheDocument();
    expect(screen.getByText(/Browser notifications reach you while this tab isn’t focused/)).toBeInTheDocument();
  });

  it('requests browser notification permission once from the Settings button, never on load', async () => {
    const user = userEvent.setup();
    class FakeNotification {
      static permission: NotificationPermission = 'default';
      static requestPermission = vi.fn(async (): Promise<NotificationPermission> => {
        FakeNotification.permission = 'granted';
        return 'granted';
      });
    }
    vi.stubGlobal('Notification', FakeNotification);
    renderScreen(<NotificationsScreen />, '/settings/notifications');

    expect(FakeNotification.requestPermission).not.toHaveBeenCalled();
    expect(screen.getByTestId('notification-permission-status')).toHaveTextContent(
      'Allow browser notifications to get alerts when this tab isn’t focused.',
    );
    const enable = screen.getByTestId('notification-enable-os');
    expect(enable).toHaveTextContent('Enable browser notifications');

    await user.click(enable);
    await waitFor(() => expect(FakeNotification.requestPermission).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId('notification-permission-status')).toHaveTextContent(
      'Browser notifications are on.',
    );
    expect(screen.queryByTestId('notification-enable-os')).not.toBeInTheDocument();
    expect(FakeNotification.requestPermission).toHaveBeenCalledTimes(1);
  });

  it('shows denied browser notification status without offering the request button', async () => {
    const user = userEvent.setup();
    class FakeNotification {
      static permission: NotificationPermission = 'default';
      static requestPermission = vi.fn(async (): Promise<NotificationPermission> => {
        FakeNotification.permission = 'denied';
        return 'denied';
      });
    }
    vi.stubGlobal('Notification', FakeNotification);
    renderScreen(<NotificationsScreen />, '/settings/notifications');

    await user.click(screen.getByTestId('notification-enable-os'));
    await waitFor(() => expect(FakeNotification.requestPermission).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId('notification-permission-status')).toHaveTextContent(
      'Browser notifications are blocked.',
    );
    expect(screen.queryByTestId('notification-enable-os')).not.toBeInTheDocument();
  });

  it('shows granted status without requesting permission again', () => {
    class FakeNotification {
      static permission: NotificationPermission = 'granted';
      static requestPermission = vi.fn(async (): Promise<NotificationPermission> => 'granted');
    }
    vi.stubGlobal('Notification', FakeNotification);
    renderScreen(<NotificationsScreen />, '/settings/notifications');
    expect(screen.getByTestId('notification-permission-status')).toHaveTextContent(
      'Browser notifications are on.',
    );
    expect(screen.queryByTestId('notification-enable-os')).not.toBeInTheDocument();
    expect(FakeNotification.requestPermission).not.toHaveBeenCalled();
  });
});

describe('Voice', () => {
  it('is honestly unavailable with disabled controls and no fake download', () => {
    renderScreen(<VoiceScreen />, '/settings/voice');
    expect(screen.getByTestId('voice-screen')).toBeInTheDocument();
    expect(screen.getByTestId('voice-unavailable')).toHaveTextContent(
      'Voice typing isn’t available on this computer yet',
    );
    expect(screen.getByTestId('voice-model-balanced')).toBeDisabled();
    expect(screen.getByTestId('voice-model-high-accuracy')).toBeDisabled();
    expect(screen.getByText('Models aren’t installed')).toBeInTheDocument();
    expect(screen.getByText(/Downloading isn’t available in this build/)).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'English' })).toBeDisabled();
    expect(screen.getByTestId('voice-stop-when-stopped')).toBeDisabled();
  });
});
