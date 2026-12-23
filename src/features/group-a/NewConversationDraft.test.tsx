import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, setApiConnection, type InboxItem, type SessionInfo } from '../../shared/api';
import { STORAGE_KEYS, storage } from '../../shared/state/storage';
import { ConversationScreen } from '../group-b/components/ConversationScreen';
import { NewConversationScreen } from './NewConversationScreen';

const TEST_CONNECTION = {
  baseUrl: 'http://example.invalid',
  username: 'opencode',
  password: 'test-only-not-a-secret',
};

const DATA_URI = 'data:text/plain;base64,aGVsbG8gd29ybGQ=';
const PROJECT = { id: 'p1', canonical: '/root/projects/my-app', name: 'my-app' };

function makeSession(id: string): SessionInfo {
  return {
    id,
    projectID: 'p1',
    cost: 0,
    tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
    time: { created: 1, updated: 2 },
    title: 'New conversation',
    location: { directory: PROJECT.canonical },
  };
}

function makeInboxItem(sessionId: string): InboxItem {
  return {
    id: 'inbox_1',
    sessionID: sessionId,
    time: { created: 1 },
    type: 'user',
    delivery: 'steer',
  };
}

function mockNewConversationApi() {
  vi.spyOn(api, 'listProjects').mockResolvedValue([PROJECT]);
  vi.spyOn(api, 'listAgents').mockResolvedValue([]);
  vi.spyOn(api, 'listPermissions').mockResolvedValue([]);
  vi.spyOn(api, 'listForms').mockResolvedValue([]);
}

function mockConversationHydration() {
  vi.spyOn(api, 'getSession').mockImplementation(async (id) => makeSession(id));
  vi.spyOn(api, 'getMessages').mockResolvedValue({ data: [] });
  vi.spyOn(api, 'getInbox').mockResolvedValue([]);
  vi.spyOn(api, 'getSessionPermissions').mockResolvedValue([]);
  vi.spyOn(api, 'getSessionForms').mockResolvedValue([]);
  vi.spyOn(api, 'getActiveSessions').mockResolvedValue({});
  vi.spyOn(api, 'markSessionViewed').mockResolvedValue(undefined);
}

function renderNewOnly() {
  return render(
    <MemoryRouter initialEntries={['/new']}>
      <Routes>
        <Route path="/new" element={<NewConversationScreen />} />
      </Routes>
    </MemoryRouter>,
  );
}

function renderNewAndConversation() {
  return render(
    <MemoryRouter initialEntries={['/new']}>
      <Routes>
        <Route path="/new" element={<NewConversationScreen />} />
        <Route path="/session/:id" element={<ConversationScreen />} />
      </Routes>
    </MemoryRouter>,
  );
}

async function findReadyNewComposer(): Promise<HTMLTextAreaElement> {
  const input = (await screen.findByTestId('new-conversation-composer')) as HTMLTextAreaElement;
  await waitFor(() => expect(screen.getByTestId('new-conversation-send')).not.toBeDisabled());
  return input;
}

async function findReadyConversationComposer(): Promise<HTMLTextAreaElement> {
  const input = (await screen.findByTestId('composer-input')) as HTMLTextAreaElement;
  await waitFor(() => expect(input).not.toBeDisabled());
  return input;
}

beforeEach(() => {
  localStorage.clear();
  setApiConnection(TEST_CONNECTION);
  mockNewConversationApi();
});

afterEach(() => {
  setApiConnection(null);
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('NewConversationScreen drafts and attachments', () => {
  it('restores the new-conversation draft and attachment data across reloads and persists edits', async () => {
    storage.writeJson(STORAGE_KEYS.drafts, {
      'draft:new': {
        text: 'New draft text',
        files: [{ uri: DATA_URI, name: 'spec.txt', description: 'text/plain' }],
      },
      other: 'keep me',
    });

    const first = renderNewOnly();
    const input = await findReadyNewComposer();
    expect(input).toHaveValue('New draft text');
    expect(screen.getByText('spec.txt')).toBeInTheDocument();

    fireEvent.change(input, { target: { value: 'Edited new draft' } });
    expect(storage.readJson(STORAGE_KEYS.drafts, {})).toEqual({
      'draft:new': {
        text: 'Edited new draft',
        files: [{ uri: DATA_URI, name: 'spec.txt', description: 'text/plain' }],
      },
      other: 'keep me',
    });
    first.unmount();

    const second = renderNewOnly();
    const restored = await findReadyNewComposer();
    expect(restored).toHaveValue('Edited new draft');
    expect(screen.getByText('spec.txt')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Remove spec.txt' }));
    await waitFor(() => expect(screen.queryByText('spec.txt')).not.toBeInTheDocument());
    expect(storage.readJson(STORAGE_KEYS.drafts, {})).toEqual({
      'draft:new': { text: 'Edited new draft', files: [] },
      other: 'keep me',
    });
    second.unmount();

    renderNewOnly();
    const third = await findReadyNewComposer();
    expect(third).toHaveValue('Edited new draft');
    expect(screen.queryByText('spec.txt')).not.toBeInTheDocument();
  });

  it('transfers text and attachment data to the new session after a failed first prompt so Retry sends both', async () => {
    storage.writeJson(STORAGE_KEYS.drafts, {
      'draft:new': {
        text: 'Unsent first prompt',
        files: [{ uri: DATA_URI, name: 'spec.txt', description: 'text/plain' }],
      },
      other: 'keep me',
    });
    mockConversationHydration();
    const created = makeSession('ses_first');
    vi.spyOn(api, 'createSession').mockResolvedValue(created);
    const sendPrompt = vi
      .spyOn(api, 'sendPrompt')
      .mockRejectedValueOnce(new Error('Network down'))
      .mockResolvedValue(makeInboxItem(created.id));

    renderNewAndConversation();
    await findReadyNewComposer();
    fireEvent.click(screen.getByTestId('new-conversation-send'));

    const conversationInput = await findReadyConversationComposer();
    expect(conversationInput).toHaveValue('Unsent first prompt');
    expect(screen.getByText('spec.txt')).toBeInTheDocument();
    expect(screen.getByTestId('chat-prompt-error')).toHaveTextContent(
      'Conversation started, but the message wasn’t sent.',
    );
    expect(screen.queryByTestId('chat-draft-storage-notice')).not.toBeInTheDocument();
    expect(storage.readJson(STORAGE_KEYS.drafts, {})).toEqual({
      other: 'keep me',
      ses_first: 'Unsent first prompt',
    });
    expect(storage.readJson(STORAGE_KEYS.draftAttachments, {})).toEqual({
      ses_first: [{ uri: DATA_URI, name: 'spec.txt', description: 'text/plain' }],
    });

    fireEvent.click(screen.getByTestId('chat-send-retry'));
    await waitFor(() => expect(sendPrompt).toHaveBeenCalledTimes(2));
    expect(sendPrompt.mock.calls[1][1].text).toBe('Unsent first prompt');
    expect(sendPrompt.mock.calls[1][1].files?.[0]?.uri).toBe(DATA_URI);
    await waitFor(() => expect(conversationInput).toHaveValue(''));
    expect(screen.queryByText('spec.txt')).not.toBeInTheDocument();
    expect(storage.readJson(STORAGE_KEYS.drafts, {})).toEqual({ other: 'keep me' });
    expect(storage.readJson(STORAGE_KEYS.draftAttachments, {})).toEqual({});
  });

  it('warns for an over-limit edited draft and keeps the in-memory text and attachment through a failed first prompt', async () => {
    storage.writeJson(STORAGE_KEYS.drafts, {
      'draft:new': {
        text: 'small',
        files: [{ uri: DATA_URI, name: 'spec.txt', description: 'text/plain' }],
      },
      other: 'keep me',
    });
    mockConversationHydration();
    const created = makeSession('ses_oversize');
    vi.spyOn(api, 'createSession').mockResolvedValue(created);
    const sendPrompt = vi
      .spyOn(api, 'sendPrompt')
      .mockRejectedValueOnce(new Error('Network down'))
      .mockResolvedValue(makeInboxItem(created.id));

    renderNewAndConversation();
    const input = await findReadyNewComposer();
    const huge = 'x'.repeat(1_060_000);
    fireEvent.change(input, { target: { value: huge } });

    expect(await screen.findByTestId('new-draft-storage-notice')).toHaveTextContent(
      'Draft not saved — over the 2 MB limit',
    );
    expect(input.value.length).toBe(huge.length);
    expect(screen.getByText('spec.txt')).toBeInTheDocument();
    // The last successful stored copy is stale, but the in-memory draft is authoritative.
    expect(storage.readJson(STORAGE_KEYS.drafts, {})).toEqual({
      'draft:new': {
        text: 'small',
        files: [{ uri: DATA_URI, name: 'spec.txt', description: 'text/plain' }],
      },
      other: 'keep me',
    });

    fireEvent.click(screen.getByTestId('new-conversation-send'));

    const conversationInput = await findReadyConversationComposer();
    expect(conversationInput.value.length).toBe(huge.length);
    expect(screen.getByText('spec.txt')).toBeInTheDocument();
    expect(screen.getByTestId('chat-draft-storage-notice')).toHaveTextContent(
      'Draft not saved — over the 2 MB limit',
    );
    expect(screen.getByTestId('chat-prompt-error')).toHaveTextContent(
      'Conversation started, but the message wasn’t sent.',
    );
    // Oversized draft was not written to the session key; the new draft key was cleared.
    expect(storage.readJson(STORAGE_KEYS.drafts, {})).toEqual({ other: 'keep me' });
    expect(storage.readJson(STORAGE_KEYS.draftAttachments, {})).toEqual({});

    fireEvent.click(screen.getByTestId('chat-send-retry'));
    await waitFor(() => expect(sendPrompt).toHaveBeenCalledTimes(2));
    expect(sendPrompt.mock.calls[1][1].text?.length).toBe(huge.length);
    expect(sendPrompt.mock.calls[1][1].files?.[0]?.uri).toBe(DATA_URI);
    await waitFor(() => expect(conversationInput).toHaveValue(''));
    expect(screen.queryByText('spec.txt')).not.toBeInTheDocument();
  });
});
