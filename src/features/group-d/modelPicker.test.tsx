import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentInfo, ModelInfo, SessionInfo } from '../../shared/api/types';
import { openModelPicker, type ModelPickerOpenOptions } from '../../shared/state/modelPicker';
import { getSettingsSnapshot, updateSettings } from '../../shared/state/settings';
import { ModelPickerHost } from './index';
import { resetModelPickerCatalogCache } from './ModelPickerHost';

const mocks = vi.hoisted(() => ({
  listModels: vi.fn(),
  listAgents: vi.fn(),
  getDefaultModel: vi.fn(),
  getSession: vi.fn(),
  setSessionModel: vi.fn(),
  setSessionAgent: vi.fn(),
}));

vi.mock('../../shared/api/api', () => ({
  api: {
    listModels: mocks.listModels,
    listAgents: mocks.listAgents,
    getDefaultModel: mocks.getDefaultModel,
    getSession: mocks.getSession,
    setSessionModel: mocks.setSessionModel,
    setSessionAgent: mocks.setSessionAgent,
    // Runtime reload after a successful apply probes these; empty results are fine.
    getMessages: vi.fn().mockResolvedValue({ data: [], cursor: {} }),
    getInbox: vi.fn().mockResolvedValue([]),
    getSessionPermissions: vi.fn().mockResolvedValue([]),
    getSessionForms: vi.fn().mockResolvedValue([]),
    getActiveSessions: vi.fn().mockResolvedValue({}),
  },
  setApiConnection: vi.fn(),
  getApiConnection: () => ({ baseUrl: 'http://example.invalid', username: 'opencode', password: 'test-only-not-a-secret' }),
}));

const BIG_PICKLE: ModelInfo = {
  id: 'big-pickle',
  modelID: 'big-pickle',
  providerID: 'opencode',
  name: 'Big Pickle',
  variants: [],
  cost: [{ input: 0, output: 0 }],
  enabled: true,
  status: 'active',
  limit: { context: 200000, output: 32000 },
} as ModelInfo;

const DEEPSEEK: ModelInfo = {
  id: 'deepseek-flash',
  modelID: 'deepseek-flash',
  providerID: 'opencode',
  name: 'DeepSeek Flash',
  variants: [{ id: 'low' }, { id: 'medium' }, { id: 'max' }],
  cost: [{ input: 0, output: 0 }],
  enabled: true,
  status: 'active',
  limit: { context: 128000, output: 8192 },
} as ModelInfo;

const PAID: ModelInfo = {
  id: 'paid-1',
  modelID: 'paid-1',
  providerID: 'acme',
  name: 'Acme Paid',
  variants: [],
  cost: [{ input: 2, output: 4 }],
  enabled: true,
  status: 'active',
} as ModelInfo;

const DISABLED: ModelInfo = {
  id: 'disabled-1',
  modelID: 'disabled-1',
  providerID: 'acme',
  name: 'Disabled Model',
  variants: [],
  enabled: false,
  status: 'active',
} as ModelInfo;

const AGENTS: AgentInfo[] = [
  { id: 'build', name: 'Build', description: 'Works on your code and runs tools.' },
  { id: 'plan', name: 'Plan', description: 'Plans before making changes.' },
  { id: 'compaction', hidden: true },
];

function sessionFixture(tokensInput = 150): SessionInfo {
  return {
    id: 'ses_1',
    projectID: 'proj_1',
    agent: 'build',
    model: { id: 'big-pickle', providerID: 'opencode' },
    cost: 0,
    tokens: { input: tokensInput, output: 50, reasoning: 0, cache: { read: 0, write: 0 } },
    time: { created: 1, updated: 2 },
    location: { directory: '/tmp/proj' },
  } as SessionInfo;
}

function Harness() {
  const [lastOpen, setLastOpen] = useState<ModelPickerOpenOptions | null>(null);
  return (
    <div>
      <button type="button" onClick={() => lastOpen && openModelPicker(lastOpen)} data-testid="reopen">
        Reopen
      </button>
      <button
        type="button"
        onClick={() => {
          const options: ModelPickerOpenOptions = { mode: 'session', sessionId: 'ses_1' };
          setLastOpen(options);
          openModelPicker(options);
        }}
      >
        Open session picker
      </button>
      <button
        type="button"
        onClick={() => {
          const options: ModelPickerOpenOptions = { mode: 'default' };
          setLastOpen(options);
          openModelPicker(options);
        }}
      >
        Open default picker
      </button>
      <ModelPickerHost />
    </div>
  );
}

function resetSettings() {
  updateSettings({
    mode: 'auto',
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

beforeEach(() => {
  vi.clearAllMocks();
  resetModelPickerCatalogCache();
  resetSettings();
  mocks.listModels.mockResolvedValue([BIG_PICKLE, DEEPSEEK, PAID, DISABLED]);
  mocks.listAgents.mockResolvedValue(AGENTS);
  mocks.getDefaultModel.mockResolvedValue(BIG_PICKLE);
  mocks.getSession.mockResolvedValue(sessionFixture());
  mocks.setSessionModel.mockResolvedValue(undefined);
  mocks.setSessionAgent.mockResolvedValue(undefined);
});

describe('Model picker — session mode', () => {
  it('loads real models/agents, hides disabled models, shows thinking variants and applies model+variant', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Open session picker' }));

    expect(await screen.findByTestId('model-picker-sheet')).toBeInTheDocument();
    expect(screen.getByTestId('model-picker-title')).toHaveTextContent('Choose a model');
    expect(screen.queryByTestId('model-picker-server-default')).not.toBeInTheDocument();
    expect(await screen.findByTestId('model-option-opencode-big-pickle')).toBeInTheDocument();
    expect(screen.queryByTestId('model-option-acme-disabled-1')).not.toBeInTheDocument();
    expect(screen.getByTestId('agent-option-build')).toBeInTheDocument();
    expect(screen.queryByTestId('agent-option-compaction')).not.toBeInTheDocument();

    // Free is only verified for zero-cost models.
    expect(within(screen.getByTestId('model-option-opencode-big-pickle')).getByText('Free')).toBeInTheDocument();
    expect(
      within(screen.getByTestId('model-option-acme-paid-1')).queryByText('Free'),
    ).not.toBeInTheDocument();

    // Big Pickle has no variants, so no Thinking row yet.
    expect(screen.queryByTestId('thinking-level-default')).not.toBeInTheDocument();

    await user.click(screen.getByTestId('model-option-opencode-deepseek-flash'));
    expect(await screen.findByTestId('thinking-level-max')).toBeInTheDocument();
    expect(screen.getByTestId('thinking-level-low')).toHaveTextContent('Low');
    await user.click(screen.getByTestId('thinking-level-max'));

    await user.click(screen.getByTestId('model-picker-apply'));
    await waitFor(() =>
      expect(mocks.setSessionModel).toHaveBeenCalledWith('ses_1', {
        id: 'deepseek-flash',
        providerID: 'opencode',
        variant: 'max',
      }),
    );
    expect(mocks.setSessionAgent).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByTestId('model-picker-sheet')).not.toBeInTheDocument());
  });

  it('closes without a server call when nothing changed', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Open session picker' }));
    await screen.findByTestId('model-option-opencode-big-pickle');
    await user.click(screen.getByTestId('model-picker-apply'));
    await waitFor(() => expect(screen.queryByTestId('model-picker-sheet')).not.toBeInTheDocument());
    expect(mocks.setSessionModel).not.toHaveBeenCalled();
    expect(mocks.setSessionAgent).not.toHaveBeenCalled();
  });

  it('keeps the draft and shows an attention notice when the model POST fails', async () => {
    const user = userEvent.setup();
    mocks.setSessionModel.mockRejectedValue(new Error('server exploded'));
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Open session picker' }));
    await user.click(await screen.findByTestId('model-option-acme-paid-1'));
    await user.click(screen.getByTestId('model-picker-apply'));

    expect(await screen.findByText('Couldn’t change the model.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Details' })).toBeInTheDocument();
    expect(screen.getByTestId('model-picker-sheet')).toBeInTheDocument();
  });

  it('reports partial failure when the agent switch fails after the model changed', async () => {
    const user = userEvent.setup();
    mocks.setSessionAgent.mockRejectedValue(new Error('agent refused'));
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Open session picker' }));
    await user.click(await screen.findByTestId('model-option-opencode-deepseek-flash'));
    await user.click(screen.getByTestId('agent-option-plan'));
    await user.click(screen.getByTestId('model-picker-apply'));

    expect(
      await screen.findByText('Model changed, but the agent couldn’t be switched.'),
    ).toBeInTheDocument();
    expect(mocks.setSessionModel).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('model-picker-sheet')).toBeInTheDocument();
  });

  it('filters by search and shows the no-match state with clear', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Open session picker' }));
    await screen.findByTestId('model-option-opencode-big-pickle');

    fireEvent.change(screen.getByTestId('model-picker-search'), { target: { value: 'acme' } });
    expect(screen.getByTestId('model-option-acme-paid-1')).toBeInTheDocument();
    expect(screen.queryByTestId('model-option-opencode-big-pickle')).not.toBeInTheDocument();

    fireEvent.change(screen.getByTestId('model-picker-search'), { target: { value: 'zzz' } });
    expect(screen.getByText('No models match “zzz”.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(await screen.findByTestId('model-option-opencode-big-pickle')).toBeInTheDocument();
  });

  it('shows a retryable error when models fail to load with no cache', async () => {
    const user = userEvent.setup();
    mocks.listModels.mockRejectedValue(new Error('down'));
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Open session picker' }));
    expect(await screen.findByText('Couldn’t load models.')).toBeInTheDocument();
    expect(screen.getByTestId('model-picker-retry')).toBeInTheDocument();
    expect(screen.getByTestId('model-picker-apply')).toBeDisabled();
  });
});

describe('Model picker — default mode', () => {
  it('offers Server default, saves locally and makes no server model call', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Open default picker' }));

    const serverDefault = await screen.findByTestId('model-picker-server-default');
    expect(serverDefault).toHaveTextContent('Big Pickle');
    await user.click(screen.getByTestId('model-option-acme-paid-1'));
    await user.click(screen.getByTestId('agent-option-plan'));
    await user.click(screen.getByTestId('model-picker-apply'));

    await waitFor(() =>
      expect(getSettingsSnapshot().defaultModel).toEqual({ id: 'paid-1', providerID: 'acme' }),
    );
    expect(getSettingsSnapshot().defaultAgent).toBe('plan');
    expect(mocks.setSessionModel).not.toHaveBeenCalled();
    expect(mocks.setSessionAgent).not.toHaveBeenCalled();
  });

  it('shows a stored default that is gone from the server as unavailable until reselected', async () => {
    const user = userEvent.setup();
    updateSettings({ defaultModel: { id: 'gone-1', providerID: 'acme' } });
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Open default picker' }));

    const unavailable = await screen.findByTestId('model-option-acme-gone-1');
    expect(unavailable).toHaveTextContent('Unavailable on this server');
    expect(screen.getByTestId('model-picker-apply')).toBeDisabled();

    await user.click(screen.getByTestId('model-picker-server-default'));
    expect(screen.getByTestId('model-picker-apply')).not.toBeDisabled();
    await user.click(screen.getByTestId('model-picker-apply'));
    await waitFor(() => expect(getSettingsSnapshot().defaultModel).toBeNull());
  });
});

describe('Switch model', () => {
  it('disables the current model, applies, closes and invokes the retry callback', async () => {
    const user = userEvent.setup();
    const onApplied = vi.fn();
    render(
      <div>
        <button
          type="button"
          onClick={() => openModelPicker({ mode: 'switch', sessionId: 'ses_1', onApplied })}
        >
          Open switch picker
        </button>
        <ModelPickerHost />
      </div>,
    );
    await user.click(screen.getByRole('button', { name: 'Open switch picker' }));

    expect(await screen.findByTestId('switch-model-sheet')).toBeInTheDocument();
    expect(screen.getByTestId('model-picker-title')).toHaveTextContent('Switch model');
    expect(screen.queryByTestId('model-picker-server-default')).not.toBeInTheDocument();

    const current = screen.getByTestId('model-option-opencode-big-pickle');
    expect(current).toBeDisabled();
    expect(current).toHaveTextContent('Current model');

    await user.click(screen.getByTestId('model-option-opencode-deepseek-flash'));
    const apply = screen.getByTestId('model-picker-apply');
    expect(apply).toHaveTextContent('Use model and try again');
    await user.click(apply);

    await waitFor(() => expect(mocks.setSessionModel).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(onApplied).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByTestId('switch-model-sheet')).not.toBeInTheDocument());
  });

  it('disables models whose context limit is below the session token estimate', async () => {
    const user = userEvent.setup();
    mocks.getSession.mockResolvedValue(sessionFixture(200000));
    render(
      <div>
        <button type="button" onClick={() => openModelPicker({ mode: 'switch', sessionId: 'ses_1' })}>
          Open switch picker
        </button>
        <ModelPickerHost />
      </div>,
    );
    await user.click(screen.getByRole('button', { name: 'Open switch picker' }));
    const tooLong = await screen.findByTestId('model-option-opencode-deepseek-flash');
    expect(tooLong).toBeDisabled();
    expect(tooLong).toHaveTextContent('Conversation too long for this model');
  });

  it('does not invoke the retry callback when the model POST fails', async () => {
    const user = userEvent.setup();
    const onApplied = vi.fn();
    mocks.setSessionModel.mockRejectedValue(new Error('nope'));
    render(
      <div>
        <button
          type="button"
          onClick={() => openModelPicker({ mode: 'switch', sessionId: 'ses_1', onApplied })}
        >
          Open switch picker
        </button>
        <ModelPickerHost />
      </div>,
    );
    await user.click(screen.getByRole('button', { name: 'Open switch picker' }));
    await user.click(await screen.findByTestId('model-option-acme-paid-1'));
    await user.click(screen.getByTestId('model-picker-apply'));

    expect(await screen.findByText('Couldn’t change the model.')).toBeInTheDocument();
    expect(onApplied).not.toHaveBeenCalled();
    expect(screen.getByTestId('switch-model-sheet')).toBeInTheDocument();
  });
});
