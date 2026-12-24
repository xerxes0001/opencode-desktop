import {
  buildQuery,
  locationQuery,
  probeInfo,
  requestJson,
  requestVoid,
  type ApiConnection,
} from './http';
import type {
  ActiveSessionStatus,
  AgentInfo,
  CreatePtyInput,
  CreateSessionInput,
  FileDiff,
  FormAnswer,
  FormInfo,
  InboxItem,
  InterruptResponse,
  MessageListParams,
  MessageListResponse,
  ModelInfo,
  ModelRef,
  PatchSessionInput,
  PermissionDecision,
  PermissionRequest,
  ProjectInfo,
  PromptDelivery,
  PromptInput,
  PtyConnectToken,
  PtyInfo,
  SavedPermission,
  ServerInfo,
  SessionInfo,
  SessionListParams,
  SessionListResponse,
  UpdatePtyInput,
} from './types';

export { probeInfo };
export type { ApiConnection };

let activeConnection: ApiConnection | null = null;

export function setApiConnection(connection: ApiConnection | null): void {
  activeConnection = connection ? { ...connection } : null;
}

export function getApiConnection(): ApiConnection | null {
  return activeConnection ? { ...activeConnection } : null;
}

function requireConnection(): ApiConnection {
  if (!activeConnection) {
    throw new Error('No active server connection. Add a server before using the API.');
  }
  return activeConnection;
}

function unwrapData<T>(payload: unknown): T {
  if (payload && typeof payload === 'object' && 'data' in payload) {
    return (payload as { data: T }).data;
  }
  return payload as T;
}

function normalizeModelRef(model: ModelRef): ModelRef {
  const ref: ModelRef = { id: model.id, providerID: model.providerID };
  if (model.variant) ref.variant = model.variant;
  return ref;
}

const INTERNAL_AGENTS = new Set(['compaction', 'title', 'summary']);

export const api = {
  probeInfo,

  async getInfo(): Promise<ServerInfo> {
    return requestJson<ServerInfo>(requireConnection(), '/api/info');
  },

  async listSessions(params: SessionListParams = {}): Promise<SessionListResponse> {
    const initial = params.order !== 'asc' && params.order !== 'desc' ? 'desc' : params.order;
    const query: Record<string, string | number | boolean | undefined | null> = {};
    if (params.limit !== undefined) query.limit = params.limit;
    if (params.order !== undefined) query.order = params.order;
    else if (initial) query.order = initial;
    if (params.search !== undefined && params.search !== '') query.search = params.search;
    if (params.cursor) query.cursor = params.cursor;
    if (params.archived !== undefined) query.archived = params.archived;
    if (params.parentID === null) query.parentID = 'null';
    else if (typeof params.parentID === 'string') query.parentID = params.parentID;
    if (params.directory) query.directory = params.directory;
    if (params.project) query.project = params.project;
    if (params.subpath) query.subpath = params.subpath;
    const response = await requestJson<SessionListResponse>(requireConnection(), '/api/session', { query });
    return {
      data: Array.isArray(response?.data) ? response.data : [],
      cursor: response?.cursor ?? {},
    };
  },

  async getSession(id: string): Promise<SessionInfo> {
    const response = await requestJson<{ data: SessionInfo }>(
      requireConnection(),
      `/api/session/${encodeURIComponent(id)}`,
    );
    return unwrapData<SessionInfo>(response);
  },

  async createSession(input: CreateSessionInput): Promise<SessionInfo> {
    const body: Record<string, unknown> = {};
    if (input.id) body.id = input.id;
    if (input.parentID) body.parentID = input.parentID;
    if (input.title !== undefined) body.title = input.title;
    if (input.agent) body.agent = input.agent;
    if (input.model) body.model = normalizeModelRef(input.model);
    if (input.location) body.location = input.location;
    if (input.metadata) body.metadata = input.metadata;
    const response = await requestJson<{ data: SessionInfo }>(requireConnection(), '/api/session', {
      method: 'POST',
      body,
    });
    return unwrapData<SessionInfo>(response);
  },

  async patchSession(id: string, patch: PatchSessionInput): Promise<void> {
    await requestVoid(requireConnection(), `/api/session/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: patch,
    });
  },

  async deleteSession(id: string): Promise<void> {
    await requestVoid(requireConnection(), `/api/session/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  async getMessages(id: string, params: MessageListParams = {}): Promise<MessageListResponse> {
    const query: Record<string, string | number | undefined> = {};
    if (params.limit !== undefined) query.limit = params.limit;
    if (params.cursor) query.cursor = params.cursor;
    else if (params.order) query.order = params.order;
    if (params.type) query.type = params.type;
    const response = await requestJson<MessageListResponse>(
      requireConnection(),
      `/api/session/${encodeURIComponent(id)}/message`,
      { query },
    );
    return {
      data: Array.isArray(response?.data) ? response.data : [],
      cursor: response?.cursor ?? {},
    };
  },

  async getActiveSessions(): Promise<Record<string, ActiveSessionStatus>> {
    const response = await requestJson<{ data?: Record<string, ActiveSessionStatus> }>(
      requireConnection(),
      '/api/session/active',
    );
    const data = unwrapData<Record<string, ActiveSessionStatus> | undefined>(response);
    return data && typeof data === 'object' ? data : {};
  },

  async sendPrompt(id: string, body: PromptInput): Promise<InboxItem> {
    const payload: Record<string, unknown> = { text: body.text };
    if (body.id) payload.id = body.id;
    if (body.files?.length) payload.files = body.files;
    if (body.agents?.length) payload.agents = body.agents;
    if (body.skills?.length) payload.skills = body.skills;
    if (body.metadata) payload.metadata = body.metadata;
    if (body.delivery) payload.delivery = body.delivery;
    if (body.resume !== undefined) payload.resume = body.resume;
    const response = await requestJson<{ data: InboxItem }>(
      requireConnection(),
      `/api/session/${encodeURIComponent(id)}/prompt`,
      { method: 'POST', body: payload },
    );
    return unwrapData<InboxItem>(response);
  },

  async interrupt(id: string): Promise<InterruptResponse> {
    const response = await requestJson<InterruptResponse | undefined>(
      requireConnection(),
      `/api/session/${encodeURIComponent(id)}/interrupt`,
      { method: 'POST' },
    );
    return response ?? { interrupted: true };
  },

  async getInbox(id: string): Promise<InboxItem[]> {
    const response = await requestJson<{ data?: InboxItem[] } | InboxItem[]>(
      requireConnection(),
      `/api/session/${encodeURIComponent(id)}/inbox`,
    );
    const data = unwrapData<InboxItem[] | undefined>(response);
    return Array.isArray(data) ? data : Array.isArray(response) ? response : [];
  },

  async updateInboxItem(id: string, inboxID: string, delivery: PromptDelivery): Promise<void> {
    await requestVoid(
      requireConnection(),
      `/api/session/${encodeURIComponent(id)}/inbox/${encodeURIComponent(inboxID)}`,
      { method: 'PATCH', body: { delivery } },
    );
  },

  async deleteInboxItem(id: string, inboxID: string): Promise<void> {
    await requestVoid(
      requireConnection(),
      `/api/session/${encodeURIComponent(id)}/inbox/${encodeURIComponent(inboxID)}`,
      { method: 'DELETE' },
    );
  },

  async setSessionModel(id: string, model: ModelRef): Promise<void> {
    await requestVoid(requireConnection(), `/api/session/${encodeURIComponent(id)}/model`, {
      method: 'POST',
      body: { model: normalizeModelRef(model) },
    });
  },

  async setSessionAgent(id: string, agent: string): Promise<void> {
    await requestVoid(requireConnection(), `/api/session/${encodeURIComponent(id)}/agent`, {
      method: 'POST',
      body: { agent },
    });
  },

  async markSessionViewed(id: string): Promise<void> {
    await requestVoid(requireConnection(), `/api/session/${encodeURIComponent(id)}/view`, {
      method: 'POST',
      body: { idle: Date.now() },
    });
  },

  async listModels(location?: string | { directory?: string }): Promise<ModelInfo[]> {
    const response = await requestJson<{ data?: ModelInfo[] } | ModelInfo[]>(
      requireConnection(),
      '/api/model',
      { query: locationQuery(location) },
    );
    const data = unwrapData<ModelInfo[] | undefined>(response);
    return Array.isArray(data) ? data : Array.isArray(response) ? response : [];
  },

  async getDefaultModel(location?: string | { directory?: string }): Promise<ModelInfo> {
    const response = await requestJson<{ data: ModelInfo }>(
      requireConnection(),
      '/api/model/default',
      { query: locationQuery(location) },
    );
    return unwrapData<ModelInfo>(response);
  },

  async listAgents(location?: string | { directory?: string }): Promise<AgentInfo[]> {
    const response = await requestJson<{ data?: AgentInfo[] } | AgentInfo[]>(
      requireConnection(),
      '/api/agent',
      { query: locationQuery(location) },
    );
    const data = unwrapData<AgentInfo[] | undefined>(response);
    const agents = Array.isArray(data) ? data : Array.isArray(response) ? response : [];
    return agents.filter((agent) => !agent.hidden && !INTERNAL_AGENTS.has(agent.id));
  },

  async listProjects(): Promise<ProjectInfo[]> {
    const response = await requestJson<ProjectInfo[] | { data?: ProjectInfo[] }>(
      requireConnection(),
      '/api/project',
    );
    const data = unwrapData<ProjectInfo[] | undefined>(response);
    return Array.isArray(data) ? data : Array.isArray(response) ? response : [];
  },

  async listPermissions(location?: string | { directory?: string }): Promise<PermissionRequest[]> {
    const response = await requestJson<{ data?: PermissionRequest[] } | PermissionRequest[]>(
      requireConnection(),
      '/api/permission/request',
      { query: locationQuery(location) },
    );
    const data = unwrapData<PermissionRequest[] | undefined>(response);
    return Array.isArray(data) ? data : Array.isArray(response) ? response : [];
  },

  async getSessionPermissions(id: string): Promise<PermissionRequest[]> {
    const response = await requestJson<{ data?: PermissionRequest[] } | PermissionRequest[]>(
      requireConnection(),
      `/api/session/${encodeURIComponent(id)}/permission`,
    );
    const data = unwrapData<PermissionRequest[] | undefined>(response);
    return Array.isArray(data) ? data : Array.isArray(response) ? response : [];
  },

  async replyPermission(
    sessionID: string,
    requestID: string,
    decision: PermissionDecision,
    message?: string,
  ): Promise<void> {
    const body: Record<string, unknown> = { decision };
    const trimmed = message?.trim();
    if (decision === 'reject' && trimmed) body.message = trimmed;
    await requestVoid(
      requireConnection(),
      `/api/session/${encodeURIComponent(sessionID)}/permission/${encodeURIComponent(requestID)}/reply`,
      { method: 'POST', body },
    );
  },

  async listSavedPermissions(projectID?: string): Promise<SavedPermission[]> {
    const response = await requestJson<{ data?: SavedPermission[] } | SavedPermission[]>(
      requireConnection(),
      '/api/permission/saved',
      { query: projectID ? { projectID } : undefined },
    );
    const data = unwrapData<SavedPermission[] | undefined>(response);
    return Array.isArray(data) ? data : Array.isArray(response) ? response : [];
  },

  async listForms(location?: string | { directory?: string }): Promise<FormInfo[]> {
    const response = await requestJson<{ data?: FormInfo[] } | FormInfo[]>(
      requireConnection(),
      '/api/form',
      { query: locationQuery(location) },
    );
    const data = unwrapData<FormInfo[] | undefined>(response);
    return Array.isArray(data) ? data : Array.isArray(response) ? response : [];
  },

  async getSessionForms(id: string): Promise<FormInfo[]> {
    const response = await requestJson<{ data?: FormInfo[] } | FormInfo[]>(
      requireConnection(),
      `/api/session/${encodeURIComponent(id)}/form`,
    );
    const data = unwrapData<FormInfo[] | undefined>(response);
    return Array.isArray(data) ? data : Array.isArray(response) ? response : [];
  },

  async replyForm(sessionID: string, formID: string, answer: FormAnswer): Promise<void> {
    await requestVoid(
      requireConnection(),
      `/api/session/${encodeURIComponent(sessionID)}/form/${encodeURIComponent(formID)}/reply`,
      { method: 'POST', body: { answer } },
    );
  },

  async cancelForm(sessionID: string, formID: string): Promise<void> {
    await requestVoid(
      requireConnection(),
      `/api/session/${encodeURIComponent(sessionID)}/form/${encodeURIComponent(formID)}/cancel`,
      { method: 'POST' },
    );
  },

  async getSessionDiff(
    id: string,
    params: { from?: string; to?: string; context?: number } = {},
  ): Promise<FileDiff[]> {
    const query: Record<string, string | number | undefined> = {};
    if (params.from) query.from = params.from;
    if (params.to) query.to = params.to;
    if (params.context !== undefined) query.context = params.context;
    const response = await requestJson<{ data?: FileDiff[] } | FileDiff[]>(
      requireConnection(),
      `/api/session/${encodeURIComponent(id)}/diff`,
      { query },
    );
    const data = unwrapData<FileDiff[] | undefined>(response);
    return Array.isArray(data) ? data : Array.isArray(response) ? response : [];
  },

  async getVcsDiff(
    mode: 'working' | 'branch' | 'committed',
    location?: string | { directory?: string },
  ): Promise<FileDiff[]> {
    const query = { ...locationQuery(location), mode };
    const response = await requestJson<{ data?: FileDiff[] } | FileDiff[]>(
      requireConnection(),
      '/api/vcs/diff',
      { query },
    );
    const data = unwrapData<FileDiff[] | undefined>(response);
    return Array.isArray(data) ? data : Array.isArray(response) ? response : [];
  },

  async listPtys(location?: string | { directory?: string }): Promise<PtyInfo[]> {
    const response = await requestJson<{ data?: PtyInfo[] } | PtyInfo[]>(
      requireConnection(),
      '/api/pty',
      { query: locationQuery(location) },
    );
    const data = unwrapData<PtyInfo[] | undefined>(response);
    return Array.isArray(data) ? data : Array.isArray(response) ? response : [];
  },

  async createPty(
    input: CreatePtyInput = {},
    location?: string | { directory?: string },
  ): Promise<PtyInfo> {
    const response = await requestJson<{ data: PtyInfo }>(
      requireConnection(),
      '/api/pty',
      { method: 'POST', body: input, query: locationQuery(location) },
    );
    return unwrapData<PtyInfo>(response);
  },

  async getPty(id: string, location?: string | { directory?: string }): Promise<PtyInfo> {
    const response = await requestJson<{ data: PtyInfo }>(
      requireConnection(),
      `/api/pty/${encodeURIComponent(id)}`,
      { query: locationQuery(location) },
    );
    return unwrapData<PtyInfo>(response);
  },

  async updatePty(
    id: string,
    patch: UpdatePtyInput,
    location?: string | { directory?: string },
  ): Promise<PtyInfo> {
    const response = await requestJson<{ data: PtyInfo }>(
      requireConnection(),
      `/api/pty/${encodeURIComponent(id)}`,
      { method: 'PUT', body: patch, query: locationQuery(location) },
    );
    return unwrapData<PtyInfo>(response);
  },

  async deletePty(id: string, location?: string | { directory?: string }): Promise<void> {
    await requestVoid(
      requireConnection(),
      `/api/pty/${encodeURIComponent(id)}`,
      { method: 'DELETE', query: locationQuery(location) },
    );
  },

  async createPtyConnectToken(
    id: string,
    location?: string | { directory?: string },
  ): Promise<PtyConnectToken> {
    const response = await requestJson<{ data: PtyConnectToken }>(
      requireConnection(),
      `/api/pty/${encodeURIComponent(id)}/connect-token`,
      {
        method: 'POST',
        headers: { 'x-opencode-ticket': '1' },
        query: locationQuery(location),
      },
    );
    return unwrapData<PtyConnectToken>(response);
  },
};

export type ApiClient = typeof api;
