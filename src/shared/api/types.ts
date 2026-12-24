/* OpenCode 2 API contracts — tolerant typings verified against live 2.1.1 responses. */

export interface ServerProfile {
  id: string;
  name: string;
  url: string;
  username: string;
  createdAt: number;
}

export interface ServerInfo {
  version: string;
  pid?: number;
  urls?: string[];
  paths?: Record<string, string>;
  capabilities?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface LocationRef {
  directory?: string;
  workspaceID?: string;
  project?: string;
  [key: string]: unknown;
}

export interface ModelRef {
  id: string;
  providerID: string;
  variant?: string | null;
}

export interface ModelVariant {
  id: string;
  settings?: Record<string, unknown>;
}

export interface ModelInfo {
  id: string;
  modelID: string;
  providerID: string;
  canonical?: string;
  family?: string;
  name: string;
  compatibility?: Record<string, unknown>;
  package?: string;
  settings?: Record<string, unknown>;
  headers?: Record<string, string>;
  body?: Record<string, unknown>;
  capabilities?: {
    tools?: boolean;
    input?: string[];
    output?: string[];
    temperature?: boolean;
    reasoning?: boolean;
    [key: string]: unknown;
  };
  variants: Array<ModelVariant | string>;
  time?: { released?: number };
  cost?: Array<{ input: number; output: number; cache?: { read?: number; write?: number } }>;
  status?: 'alpha' | 'beta' | 'deprecated' | 'active' | string;
  enabled?: boolean;
  limit?: { context: number; input?: number; output: number };
  [key: string]: unknown;
}

export interface AgentInfo {
  id: string;
  name?: string;
  description?: string;
  mode?: 'subagent' | 'primary' | 'all' | string;
  hidden?: boolean;
  color?: string;
  model?: ModelRef;
  permissions?: unknown;
  [key: string]: unknown;
}

export interface ProjectInfo {
  id: string;
  canonical?: string;
  name?: string;
  vcs?: string;
  time?: { created?: number; updated?: number; active?: number };
  sandboxes?: unknown[];
  [key: string]: unknown;
}

export interface TokenUsage {
  input: number;
  output: number;
  reasoning: number;
  cache: { read: number; write: number };
}

export interface StructuredError {
  type?: string;
  message?: string;
  status?: number;
  code?: string;
  name?: string;
  [key: string]: unknown;
}

export interface SessionTime {
  created: number;
  updated: number;
  idle?: number;
  viewed?: number;
  archived?: number;
}

export interface SessionInfo {
  id: string;
  parentID?: string;
  projectID: string;
  agent?: string;
  model?: ModelRef;
  cost: number;
  tokens: TokenUsage;
  outcome?: 'succeeded' | 'failed' | 'interrupted' | string;
  time: SessionTime;
  title?: string;
  metadata?: Record<string, unknown>;
  permissions?: unknown[];
  location: LocationRef;
  subpath?: string;
  fork?: unknown;
  revert?: unknown;
}

export interface CursorEnvelope {
  previous?: string | null;
  next?: string | null;
}

export interface SessionListResponse {
  data: SessionInfo[];
  cursor?: CursorEnvelope;
}

export interface SessionListParams {
  limit?: number;
  order?: 'asc' | 'desc';
  search?: string;
  cursor?: string;
  archived?: boolean;
  parentID?: string | null;
  directory?: string;
  project?: string;
  subpath?: string;
}

export interface CreateSessionInput {
  id?: string;
  parentID?: string;
  title?: string;
  agent?: string;
  model?: ModelRef;
  location?: { directory?: string; workspaceID?: string };
  metadata?: Record<string, unknown>;
}

export interface PatchSessionInput {
  title?: string | null;
  metadata?: Record<string, unknown> | null;
  permissions?: unknown[] | null;
  archived?: number | null;
}

export interface MessageTime {
  created: number;
  streamed?: number;
  completed?: number;
  ran?: number;
  [key: string]: unknown;
}

export interface ToolContentText {
  type: 'text';
  text: string;
}

export interface ToolContentFile {
  type: 'file';
  uri: string;
  mime?: string;
  name?: string;
}

export type ToolContent = ToolContentText | ToolContentFile;

export interface ToolStateStreaming {
  status: 'streaming';
  input: string;
  [key: string]: unknown;
}

export interface ToolStateRunning {
  status: 'running';
  input: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface ToolStateCompleted {
  status: 'completed';
  input: Record<string, unknown>;
  content: ToolContent[];
  metadata?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface ToolStateError {
  status: 'error';
  input: Record<string, unknown>;
  error: StructuredError;
  content?: ToolContent[];
  metadata?: Record<string, unknown>;
  [key: string]: unknown;
}

export type ToolState = ToolStateStreaming | ToolStateRunning | ToolStateCompleted | ToolStateError;

export interface AssistantContentText {
  type: 'text';
  text: string;
  state?: string;
  native?: unknown;
  time?: { created?: number; completed?: number; [key: string]: unknown };
  [key: string]: unknown;
}

export interface AssistantContentReasoning {
  type: 'reasoning';
  text: string;
  state?: string;
  native?: unknown;
  time?: { created?: number; completed?: number; [key: string]: unknown };
  [key: string]: unknown;
}

export interface AssistantContentTool {
  type: 'tool';
  id: string;
  name: string;
  executed?: boolean;
  state: ToolState;
  time?: MessageTime;
  native?: unknown;
  [key: string]: unknown;
}

export type AssistantContent = AssistantContentText | AssistantContentReasoning | AssistantContentTool;

export interface RetryInfo {
  attempt?: number;
  at?: number;
  error?: StructuredError;
  [key: string]: unknown;
}

export interface UserMessage {
  type: 'user';
  id: string;
  time: MessageTime;
  text: string;
  files?: PromptFileAttachment[];
  agents?: unknown[];
  skills?: unknown[];
  metadata?: Record<string, unknown>;
}

export interface AssistantMessage {
  type: 'assistant';
  id: string;
  time: MessageTime;
  agent?: string;
  model?: ModelRef;
  content: AssistantContent[];
  snapshot?: unknown;
  finish?: string;
  rawFinish?: string;
  cost?: number;
  tokens?: TokenUsage;
  error?: StructuredError;
  retry?: RetryInfo;
  metadata?: Record<string, unknown>;
}

export interface SyntheticMessage {
  type: 'synthetic';
  id: string;
  time: MessageTime;
  text: string;
  description?: string;
  metadata?: Record<string, unknown>;
}

export interface SystemMessage {
  type: 'system';
  id: string;
  time: MessageTime;
  text: string;
  description?: string;
  metadata?: Record<string, unknown>;
}

export interface SkillMessage {
  type: 'skill';
  id: string;
  time: MessageTime;
  skill: string;
  name: string;
  text: string;
  metadata?: Record<string, unknown>;
}

export interface ShellOutput {
  output: string;
  cursor: number;
  size: number;
  truncated: boolean;
}

export interface ShellMessage {
  type: 'shell';
  id: string;
  time: MessageTime;
  shellID: string;
  command: string;
  status: 'running' | 'exited' | 'timeout' | 'killed' | string;
  exit?: number;
  output?: ShellOutput;
  metadata?: Record<string, unknown>;
}

export interface AgentSwitchedMessage {
  type: 'agent-switched';
  id: string;
  time: MessageTime;
  agent: string;
  previous?: string;
  metadata?: Record<string, unknown>;
}

export interface ModelSwitchedMessage {
  type: 'model-switched';
  id: string;
  time: MessageTime;
  model: ModelRef;
  previous?: ModelRef;
  metadata?: Record<string, unknown>;
}

export interface LocationSwitchedMessage {
  type: 'location-switched';
  id: string;
  time: MessageTime;
  projectID?: string;
  subpath?: string;
  location: LocationRef;
  previous?: LocationRef;
  metadata?: Record<string, unknown>;
}

export interface CompactionMessage {
  type: 'compaction';
  id: string;
  time: MessageTime;
  status: 'running' | 'completed' | 'failed' | string;
  reason?: 'auto' | 'manual' | string;
  model?: ModelRef;
  summary?: string;
  error?: StructuredError;
  cost?: number;
  tokens?: TokenUsage;
  metadata?: Record<string, unknown>;
}

export interface IdleMessage {
  type: 'idle';
  id: string;
  time: MessageTime;
  outcome: 'succeeded' | 'failed' | 'interrupted' | string;
  error?: StructuredError;
  metadata?: Record<string, unknown>;
}

export type SessionMessage =
  | UserMessage
  | AssistantMessage
  | SyntheticMessage
  | SystemMessage
  | SkillMessage
  | ShellMessage
  | AgentSwitchedMessage
  | ModelSwitchedMessage
  | LocationSwitchedMessage
  | CompactionMessage
  | IdleMessage;

export interface MessageListResponse {
  data: SessionMessage[];
  cursor?: CursorEnvelope;
}

export interface MessageListParams {
  limit?: number;
  order?: 'asc' | 'desc';
  cursor?: string;
  type?: string;
}

export interface PromptFileAttachment {
  uri: string;
  name?: string;
  description?: string;
  mention?: string;
  [key: string]: unknown;
}

export type PromptDelivery = 'steer' | 'queue';

export interface PromptInput {
  id?: string;
  text: string;
  files?: PromptFileAttachment[];
  agents?: unknown[];
  skills?: unknown[];
  metadata?: Record<string, unknown>;
  delivery?: PromptDelivery;
  resume?: boolean;
}

export interface InboxUserPayload {
  text?: string;
  files?: PromptFileAttachment[];
  agents?: unknown[];
  skills?: unknown[];
  metadata?: Record<string, unknown>;
}

export interface InboxItem {
  id: string;
  sessionID: string;
  time?: { created: number };
  timeCreated?: number;
  type: 'user' | 'synthetic' | 'compaction' | 'move' | string;
  payload?: InboxUserPayload | Record<string, unknown>;
  delivery?: PromptDelivery;
  [key: string]: unknown;
}

export interface InterruptResponse {
  interrupted: boolean;
  [key: string]: unknown;
}

export interface ActiveSessionStatus {
  type: 'running' | 'busy' | 'retry' | 'idle' | string;
  attempt?: number;
  message?: string;
  next?: number;
  [key: string]: unknown;
}

export interface PermissionSource {
  type?: string;
  messageID?: string;
  id?: string;
  [key: string]: unknown;
}

export interface PermissionRequest {
  id: string;
  sessionID: string;
  action: string;
  resources?: string[];
  save?: string[];
  metadata?: Record<string, unknown>;
  source?: PermissionSource;
  message?: string;
  [key: string]: unknown;
}

export type PermissionDecision = 'once' | 'always' | 'reject';

export interface SavedPermission {
  id: string;
  projectID?: string;
  action: string;
  resource?: string;
  time?: { created?: number } | number;
  [key: string]: unknown;
}

export interface FormOption {
  value: string;
  label: string;
  description?: string;
}

export interface FormWhen {
  key: string;
  op: 'eq' | 'neq';
  value: string | number | boolean;
}

interface FormFieldBase {
  key: string;
  title?: string;
  description?: string;
  required?: boolean;
  hidden?: boolean;
  when?: FormWhen[];
}

export interface FormStringField extends FormFieldBase {
  type: 'string';
  format?: 'email' | 'uri' | 'date' | 'date-time';
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  placeholder?: string;
  default?: string;
  options?: FormOption[];
  custom?: boolean;
}

export interface FormNumberField extends FormFieldBase {
  type: 'number' | 'integer';
  minimum?: number;
  maximum?: number;
  default?: number;
}

export interface FormBooleanField extends FormFieldBase {
  type: 'boolean';
  default?: boolean;
}

export interface FormMultiselectField extends FormFieldBase {
  type: 'multiselect';
  options: FormOption[];
  minItems?: number;
  maxItems?: number;
  custom?: boolean;
  default?: string[];
}

export interface FormExternalField extends FormFieldBase {
  type: 'external';
  url: string;
}

export type FormField =
  | FormStringField
  | FormNumberField
  | FormBooleanField
  | FormMultiselectField
  | FormExternalField;

export type FormAnswerValue = string | number | boolean | string[];
export type FormAnswer = Record<string, FormAnswerValue>;

export interface FormInfo {
  id: string;
  sessionID: string;
  title: string;
  metadata?: Record<string, unknown>;
  fields: FormField[];
  [key: string]: unknown;
}

export interface FileDiff {
  file: string;
  patch: string;
  additions: number;
  deletions: number;
  status: 'added' | 'deleted' | 'modified' | string;
  [key: string]: unknown;
}

export interface EventEnvelope<T = unknown> {
  id?: string;
  created?: number;
  type: string;
  location?: LocationRef;
  metadata?: Record<string, unknown>;
  data?: T;
  durable?: {
    aggregateID?: string;
    seq?: number;
    version?: number;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export interface ApiResultEnvelope<T> {
  data: T;
}

export interface LocatedEnvelope<T> {
  location?: LocationRef;
  data: T;
}

export interface PtySize {
  rows: number;
  cols: number;
}

export interface PtyInfo {
  id: string;
  title: string;
  command: string;
  args: string[];
  cwd: string;
  status: 'running' | 'exited';
  pid: number;
  exitCode?: number;
  sessionID?: string;
  foregroundProcess?: string | null;
  size?: PtySize;
  output?: { head: number; tail: number };
  [key: string]: unknown;
}

export interface CreatePtyInput {
  command?: string;
  args?: string[];
  cwd?: string;
  title?: string;
  env?: Record<string, string>;
  size?: PtySize;
}

export interface UpdatePtyInput {
  title?: string;
  size?: PtySize;
}

export interface PtyConnectToken {
  ticket: string;
  expires_in: number;
}
