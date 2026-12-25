import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, setApiConnection, type InboxItem, type SessionInfo } from '../../../shared/api';
import { STORAGE_KEYS, storage } from '../../../shared/state/storage';
import { ConversationScreen } from './ConversationScreen';

const TEST_CONNECTION = {
  baseUrl: 'http://example.invalid',
  username: 'opencode',
  password: 'test-only-not-a-secret',
};

const DATA_URI = 'data:text/plain;base64,aGVsbG8gd29ybGQ=';

function makeSession(id: string): SessionInfo {
  return {
    id,
    projectID: 'project',
    cost: 0,
    tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
    time: { created: 1, updated: 2 },
    title: 'Draft test',
    location: { directory: '/root/projects/my-app' },
  };
}

function makeInboxItem(sessionId: string, id = 'inbox_1'): InboxItem {
  return {
    id,
    sessionID: sessionId,
    time: { created: 1 },
    type: 'user',
    delivery: 'steer',
  };
}

function seedSessionDraft(sessionId: string, text: string, uri = DATA_URI, name = 'note.txt') {
  storage.writeJson(STORAGE_KEYS.drafts, {
    other: 'keep me',
    [sessionId]: text,
  });
  storage.writeJson(STORAGE_KEYS.draftAttachments, {
    [sessionId]: [{ uri, name, description: 'text/plain' }],
  });
}

function mockConversationApi(sessionId: string) {
  vi.spyOn(api, 'getSession').mockResolvedValue(makeSession(sessionId));
  vi.spyOn(api, 'getMessages').mockResolvedValue({ data: [] });
  vi.spyOn(api, 'getInbox').mockResolvedValue([]);
  vi.spyOn(api, 'getSessionPermissions').mockResolvedValue([]);
  vi.spyOn(api, 'getSessionForms').mockResolvedValue([]);
  vi.spyOn(api, 'getActiveSessions').mockResolvedValue({});
  vi.spyOn(api, 'markSessionViewed').mockResolvedValue(undefined);
  return vi.spyOn(api, 'sendPrompt').mockResolvedValue(makeInboxItem(sessionId));
}

async function renderConversation(
  sessionId: string,
  initialEntry?: { pathname: string; state?: unknown },
) {
  const result = render(
    <MemoryRouter initialEntries={[initialEntry ?? `/session/${sessionId}`]}>
      <Routes>
        <Route path="/session/:id" element={<ConversationScreen />} />
      </Routes>
    </MemoryRouter>,
  );
  const input = await screen.findByTestId('composer-input');
  await waitFor(() => expect(input).not.toBeDisabled());
  return { ...result, input };
}

beforeEach(() => {
  localStorage.clear();
  setApiConnection(TEST_CONNECTION);
});

afterEach(() => {
  setApiConnection(null);
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('ConversationScreen drafts and attachments', () => {
  it('restores per-session text and attachment data across reloads and persists edits', async () => {
    const sessionId = 'ses_draft_reload';
    seedSessionDraft(sessionId, 'Saved draft');
    mockConversationApi(sessionId);

    const first = await renderConversation(sessionId);
    expect(first.input).toHaveValue('Saved draft');
    expect(screen.getByText('note.txt')).toBeInTheDocument();

    fireEvent.change(first.input, { target: { value: 'Updated draft' } });
    expect(storage.readJson(STORAGE_KEYS.drafts, {})).toEqual({
      other: 'keep me',
      [sessionId]: 'Updated draft',
    });
    expect(storage.readJson(STORAGE_KEYS.draftAttachments, {})).toEqual({
      [sessionId]: [{ uri: DATA_URI, name: 'note.txt', description: 'text/plain' }],
    });
    first.unmount();

    const second = await renderConversation(sessionId);
    expect(second.input).toHaveValue('Updated draft');
    expect(screen.getByText('note.txt')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Remove note.txt' }));
    await waitFor(() => expect(screen.queryByText('note.txt')).not.toBeInTheDocument());
    expect(storage.readJson(STORAGE_KEYS.drafts, {})).toEqual({
      other: 'keep me',
      [sessionId]: 'Updated draft',
    });
    expect(storage.readJson(STORAGE_KEYS.draftAttachments, {})).toEqual({});
    second.unmount();

    const third = await renderConversation(sessionId);
    expect(third.input).toHaveValue('Updated draft');
    expect(screen.queryByText('note.txt')).not.toBeInTheDocument();
  });

  it('keeps text and attachment data after a failed send and sends both again from Retry', async () => {
    const sessionId = 'ses_draft_retry';
    seedSessionDraft(sessionId, 'Please send this');
    const sendPrompt = vi
      .spyOn(api, 'sendPrompt')
      .mockRejectedValueOnce(new Error('Network down'))
      .mockResolvedValue(makeInboxItem(sessionId));
    vi.spyOn(api, 'getSession').mockResolvedValue(makeSession(sessionId));
    vi.spyOn(api, 'getMessages').mockResolvedValue({ data: [] });
    vi.spyOn(api, 'getInbox').mockResolvedValue([]);
    vi.spyOn(api, 'getSessionPermissions').mockResolvedValue([]);
    vi.spyOn(api, 'getSessionForms').mockResolvedValue([]);
    vi.spyOn(api, 'getActiveSessions').mockResolvedValue({});
    vi.spyOn(api, 'markSessionViewed').mockResolvedValue(undefined);

    const { input } = await renderConversation(sessionId);
    fireEvent.click(screen.getByTestId('chat-send-button'));

    expect(await screen.findByTestId('chat-send-error')).toBeInTheDocument();
    expect(sendPrompt).toHaveBeenCalledTimes(1);
    expect(sendPrompt.mock.calls[0][1].text).toBe('Please send this');
    expect(sendPrompt.mock.calls[0][1].files?.[0]?.uri).toBe(DATA_URI);

    // Failure leaves both visible and persisted.
    expect(input).toHaveValue('Please send this');
    expect(screen.getByText('note.txt')).toBeInTheDocument();
    expect(storage.readJson(STORAGE_KEYS.drafts, {})).toEqual({
      other: 'keep me',
      [sessionId]: 'Please send this',
    });
    expect(storage.readJson(STORAGE_KEYS.draftAttachments, {})).toEqual({
      [sessionId]: [{ uri: DATA_URI, name: 'note.txt', description: 'text/plain' }],
    });

    fireEvent.click(screen.getByTestId('chat-send-retry'));
    await waitFor(() => expect(sendPrompt).toHaveBeenCalledTimes(2));
    expect(sendPrompt.mock.calls[1][1].text).toBe('Please send this');
    expect(sendPrompt.mock.calls[1][1].files?.[0]?.uri).toBe(DATA_URI);

    await waitFor(() => expect(input).toHaveValue(''));
    expect(screen.queryByText('note.txt')).not.toBeInTheDocument();
    expect(storage.readJson(STORAGE_KEYS.drafts, {})).toEqual({ other: 'keep me' });
    expect(storage.readJson(STORAGE_KEYS.draftAttachments, {})).toEqual({});
  });

  it('keeps text typed while the send request is still in flight', async () => {
    const sessionId = 'ses_draft_in_flight';
    const sendPrompt = mockConversationApi(sessionId);
    let finishSend: (item: InboxItem) => void = () => {};
    sendPrompt.mockImplementation(
      () =>
        new Promise<InboxItem>((resolve) => {
          finishSend = resolve;
        }),
    );

    const { input } = await renderConversation(sessionId);
    fireEvent.change(input, { target: { value: 'first message' } });
    fireEvent.click(screen.getByTestId('chat-send-button'));
    await waitFor(() => expect(sendPrompt).toHaveBeenCalledTimes(1));

    // The composer stays editable, so the next line can be typed before the POST resolves.
    fireEvent.change(input, { target: { value: 'first message\nsecond message' } });

    await act(async () => {
      finishSend(makeInboxItem(sessionId));
    });

    expect(input).toHaveValue('first message\nsecond message');
    expect(storage.readJson(STORAGE_KEYS.drafts, {})).toEqual({
      [sessionId]: 'first message\nsecond message',
    });
  });

  it('warns visibly when a draft is over the 2 MB limit and leaves the previous saved copy intact', async () => {
    const sessionId = 'ses_draft_oversize';
    seedSessionDraft(sessionId, 'small', DATA_URI, 'small.txt');
    mockConversationApi(sessionId);
    const { input } = await renderConversation(sessionId);

    const huge = 'x'.repeat(1_060_000);
    fireEvent.change(input, { target: { value: huge } });

    const notice = screen.getByTestId('chat-draft-storage-notice');
    expect(notice).toHaveTextContent('Draft not saved — over the 2 MB limit');
    expect(notice).toHaveTextContent(/stays here/);
    expect(input).toHaveValue(huge);
    expect(screen.getByText('small.txt')).toBeInTheDocument();
    expect(storage.readJson(STORAGE_KEYS.drafts, {})).toEqual({
      other: 'keep me',
      [sessionId]: 'small',
    });
    expect(storage.readJson(STORAGE_KEYS.draftAttachments, {})).toEqual({
      [sessionId]: [{ uri: DATA_URI, name: 'small.txt', description: 'text/plain' }],
    });
  });

  it('warns visibly when browser storage refuses a write and keeps the text in place', async () => {
    const sessionId = 'ses_draft_storage_error';
    mockConversationApi(sessionId);
    const { input } = await renderConversation(sessionId);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('QuotaExceededError');
    });

    fireEvent.change(input, { target: { value: 'unsaved text' } });

    expect(screen.getByTestId('chat-draft-storage-notice')).toHaveTextContent(
      'Couldn’t save this draft',
    );
    expect(input).toHaveValue('unsaved text');
  });

  it('restores oversized pending text and attachment after a failed first prompt and retries both', async () => {
    const sessionId = 'ses_draft_pending';
    const sendPrompt = mockConversationApi(sessionId);
    const entry = {
      pathname: `/session/${sessionId}`,
      state: {
        promptError: 'Conversation started, but the message wasn’t sent.',
        pendingDraft: {
          text: 'Retry this prompt',
          files: [{ uri: DATA_URI, name: 'big.txt', description: 'text/plain' }],
        },
        draftStorageError: {
          ok: false,
          reason: 'too-large',
          bytes: 3_000_000,
          limitBytes: 2_097_152,
        },
      },
    };
    const { input } = await renderConversation(sessionId, entry);

    expect(input).toHaveValue('Retry this prompt');
    expect(screen.getByText('big.txt')).toBeInTheDocument();
    expect(screen.getByTestId('chat-prompt-error')).toHaveTextContent(
      'Conversation started, but the message wasn’t sent.',
    );
    expect(screen.getByTestId('chat-draft-storage-notice')).toHaveTextContent(
      'Draft not saved — over the 2 MB limit',
    );

    fireEvent.click(screen.getByTestId('chat-send-retry'));
    await waitFor(() => expect(sendPrompt).toHaveBeenCalledTimes(1));
    expect(sendPrompt.mock.calls[0][1].text).toBe('Retry this prompt');
    expect(sendPrompt.mock.calls[0][1].files?.[0]).toEqual({
      uri: DATA_URI,
      name: 'big.txt',
      description: 'text/plain',
    });
    await waitFor(() => expect(input).toHaveValue(''));
    expect(screen.queryByText('big.txt')).not.toBeInTheDocument();
  });
});
