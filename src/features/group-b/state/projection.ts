import { getEventSessionId } from '../../../shared/api/events';
import type {
  EventEnvelope,
  MessageTime,
  ModelRef,
  PromptFileAttachment,
  SessionMessage,
  StructuredError,
  TokenUsage,
} from '../../../shared/api/types';
import { basename } from '../../../shared/utils/basename';

/* ------------------------------------------------------------------ */
/* Normalized transcript view types                                    */
/* ------------------------------------------------------------------ */

export interface NormalizedError {
  message: string;
  type?: string;
  status?: number;
  code?: string;
  detail?: string;
  raw?: unknown;
}

export interface ToolContentTextView {
  type: 'text';
  text: string;
}

export interface ToolContentFileView {
  type: 'file';
  uri: string;
  mime?: string;
  name?: string;
}

export type ToolContentView = ToolContentTextView | ToolContentFileView;

export type ToolStatus = 'streaming' | 'running' | 'completed' | 'error';

export interface NormalizedToolState {
  status: ToolStatus;
  input?: Record<string, unknown>;
  rawInput?: string;
  content?: ToolContentView[];
  metadata?: Record<string, unknown>;
  error?: NormalizedError;
}

export interface NormalizedToolBlock {
  kind: 'tool';
  callId: string;
  name: string;
  executed?: boolean;
  state: NormalizedToolState;
  time?: MessageTime;
  createdAt?: number;
  startedAt?: number;
  completedAt?: number;
}

export interface TextBlockView {
  kind: 'text';
  ordinal: number;
  text: string;
  streaming?: boolean;
  ended?: boolean;
  time?: { created?: number; completed?: number };
}

export interface ReasoningBlockView {
  kind: 'reasoning';
  ordinal: number;
  text: string;
  streaming?: boolean;
  ended?: boolean;
  time?: { created?: number; completed?: number };
}

export type AssistantBlockView = TextBlockView | ReasoningBlockView | NormalizedToolBlock;

export interface UserTranscriptItem {
  kind: 'user';
  id: string;
  time: number;
  text: string;
  files: PromptFileAttachment[];
}

export interface AssistantTranscriptItem {
  kind: 'assistant';
  id: string;
  time: number;
  agent?: string;
  model?: ModelRef;
  blocks: AssistantBlockView[];
  finish?: string;
  rawFinish?: string;
  error?: NormalizedError;
  retry?: RetryInfoView;
  streaming: boolean;
  timeCompleted?: number;
  live?: boolean;
}

export interface RetryInfoView {
  attempt?: number;
  at?: number;
  error?: NormalizedError;
}

export interface NoticeTranscriptItem {
  kind: 'notice';
  id: string;
  noticeType: 'synthetic' | 'system' | 'skill' | 'unknown';
  time: number;
  text: string;
  description?: string;
  skill?: string;
  name?: string;
  raw?: unknown;
}

export interface MarkerTranscriptItem {
  kind: 'marker';
  id: string;
  markerType: 'agent' | 'model' | 'location';
  time: number;
  label: string;
  detail?: string;
}

export interface NormalizedShellOutput {
  output: string;
  cursor?: number;
  size?: number;
  truncated: boolean;
}

export interface ShellTranscriptItem {
  kind: 'shell';
  id: string;
  shellId: string;
  time: number;
  command: string;
  status: string;
  exit?: number;
  output?: NormalizedShellOutput;
  live?: boolean;
}

export interface CompactionTranscriptItem {
  kind: 'compaction';
  id: string;
  time: number;
  status: string;
  reason?: string;
  summary?: string;
  error?: NormalizedError;
  live?: boolean;
}

export interface IdleTranscriptItem {
  kind: 'idle';
  id: string;
  time: number;
  outcome: string;
  error?: NormalizedError;
  reason?: string;
  live?: boolean;
}

export type TranscriptItem =
  | UserTranscriptItem
  | AssistantTranscriptItem
  | NoticeTranscriptItem
  | MarkerTranscriptItem
  | ShellTranscriptItem
  | CompactionTranscriptItem
  | IdleTranscriptItem;

/* ------------------------------------------------------------------ */
/* Tolerant primitive parsers                                          */
/* ------------------------------------------------------------------ */

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function str(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function num(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function bool(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined;
}

export function normalizeError(value: unknown): NormalizedError | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed ? { message: trimmed } : undefined;
  }
  if (!isRecord(value)) {
    const message = String(value);
    return message ? { message } : undefined;
  }
  const nested = isRecord(value.error) ? value.error : undefined;
  const src = nested ?? value;
  const message =
    str(src.message)?.trim() ||
    str(value.message)?.trim() ||
    str(src.name)?.trim() ||
    str(src.type)?.trim() ||
    'Something went wrong.';
  const type = str(src.type) ?? str(src.name) ?? str(value._tag);
  const status = num(src.status) ?? num(value.status);
  const code = str(src.code) ?? str(src._tag);
  const parts: string[] = [];
  if (type) parts.push(type);
  if (status !== undefined) parts.push(`HTTP ${status}`);
  if (code && code !== type) parts.push(code);
  return {
    message,
    type,
    status,
    code,
    detail: parts.length ? parts.join(' · ') : undefined,
    raw: value,
  };
}

export function formatErrorDetails(error: NormalizedError | undefined): string | undefined {
  if (!error) return undefined;
  const lines: string[] = [error.message];
  if (error.type) lines.push(`Type: ${error.type}`);
  if (error.status !== undefined) lines.push(`Status: ${error.status}`);
  if (error.code) lines.push(`Code: ${error.code}`);
  if (error.raw !== undefined) {
    try {
      const rawText = typeof error.raw === 'string' ? error.raw : JSON.stringify(error.raw, null, 2);
      if (rawText && !lines.includes(rawText)) {
        lines.push('', rawText.length > 4000 ? `${rawText.slice(0, 4000)}…` : rawText);
      }
    } catch {
      // Raw error details are best-effort.
    }
  }
  return lines.join('\n');
}

export function filterErrorDetails(raw: unknown): string | undefined {
  return formatErrorDetails(normalizeError(raw));
}

export function isStreamCutError(error: NormalizedError | undefined): boolean {
  if (!error) return false;
  const haystack = `${error.type ?? ''} ${error.message}`.toLowerCase();
  return /stream|network|connection|disconnect|reset|timeout|timed out|econn|premature|aborted|socket|fetch failed/.test(
    haystack,
  );
}

export function normalizeToolContent(value: unknown): ToolContentView[] {
  const result: ToolContentView[] = [];
  if (!Array.isArray(value)) {
    if (typeof value === 'string' && value) result.push({ type: 'text', text: value });
    return result;
  }
  for (const entry of value) {
    if (typeof entry === 'string') {
      result.push({ type: 'text', text: entry });
      continue;
    }
    if (!isRecord(entry)) continue;
    const type = str(entry.type);
    if (type === 'file' || (type !== 'text' && typeof entry.uri === 'string')) {
      const uri = str(entry.uri);
      if (uri === undefined) continue;
      const file: ToolContentFileView = { type: 'file', uri };
      const mime = str(entry.mime);
      const name = str(entry.name);
      if (mime) file.mime = mime;
      if (name) file.name = name;
      result.push(file);
      continue;
    }
    if (type === 'text' || typeof entry.text === 'string') {
      result.push({ type: 'text', text: str(entry.text) ?? '' });
    }
  }
  return result;
}

export function normalizeToolState(rawState: unknown, rawBlock?: Record<string, unknown>): NormalizedToolState {
  const src = isRecord(rawState) ? rawState : {};
  const rawStatus = str(src.status)?.toLowerCase();
  let status: ToolStatus;
  if (rawStatus === 'streaming' || rawStatus === 'pending' || rawStatus === 'input') {
    status = 'streaming';
  } else if (rawStatus === 'running' || rawStatus === 'executing') {
    status = 'running';
  } else if (rawStatus === 'error' || rawStatus === 'failed' || rawStatus === 'failure') {
    status = 'error';
  } else if (
    rawStatus === 'completed' ||
    rawStatus === 'done' ||
    rawStatus === 'success' ||
    rawStatus === 'succeeded'
  ) {
    status = 'completed';
  } else if (src.error || rawBlock?.error) {
    status = 'error';
  } else if (Array.isArray(src.content)) {
    status = 'completed';
  } else if (typeof src.input === 'string') {
    status = 'streaming';
  } else {
    status = 'running';
  }

  const input = isRecord(src.input) ? src.input : undefined;
  let rawInput: string | undefined;
  if (typeof src.input === 'string') rawInput = src.input;
  else if (typeof src.rawInput === 'string') rawInput = src.rawInput;
  else if (typeof src.text === 'string' && status === 'streaming') rawInput = src.text;

  let content: ToolContentView[] | undefined;
  if (Array.isArray(src.content) || typeof src.content === 'string') {
    content = normalizeToolContent(src.content);
  } else if (Array.isArray(rawBlock?.content)) {
    content = normalizeToolContent(rawBlock?.content);
  }

  const metadata = isRecord(src.metadata) ? src.metadata : undefined;
  const error = normalizeError(src.error ?? rawBlock?.error);
  const result: NormalizedToolState = { status };
  if (input) result.input = input;
  if (rawInput !== undefined) result.rawInput = rawInput;
  if (content !== undefined) result.content = content;
  if (metadata) result.metadata = metadata;
  if (error) result.error = error;
  return result;
}

export function normalizePromptFiles(value: unknown): PromptFileAttachment[] {
  if (!Array.isArray(value)) return [];
  const result: PromptFileAttachment[] = [];
  for (const entry of value) {
    if (!isRecord(entry)) continue;
    const uri = str(entry.uri);
    if (!uri) continue;
    const file: PromptFileAttachment = { uri };
    const name = str(entry.name);
    const description = str(entry.description);
    const mention = str(entry.mention);
    if (name) file.name = name;
    if (description) file.description = description;
    if (mention) file.mention = mention;
    result.push(file);
  }
  return result;
}

export function normalizeShellOutput(value: unknown): NormalizedShellOutput | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === 'string') return { output: value, truncated: false };
  if (!isRecord(value)) return undefined;
  const output = str(value.output) ?? str(value.text) ?? '';
  const result: NormalizedShellOutput = { output, truncated: Boolean(value.truncated) };
  const cursor = num(value.cursor);
  const size = num(value.size);
  if (cursor !== undefined) result.cursor = cursor;
  if (size !== undefined) result.size = size;
  return result;
}

function normalizeMessageTime(value: unknown): MessageTime | undefined {
  if (!isRecord(value)) return undefined;
  const time: MessageTime = { created: num(value.created) ?? 0 };
  const streamed = num(value.streamed);
  const completed = num(value.completed);
  const ran = num(value.ran);
  if (streamed !== undefined) time.streamed = streamed;
  if (completed !== undefined) time.completed = completed;
  if (ran !== undefined) time.ran = ran;
  return time;
}

function createdTime(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (isRecord(value)) return num(value.created) ?? num(value.timeCreated) ?? 0;
  return 0;
}

function modelLabel(model: unknown): string {
  if (!isRecord(model)) return str(model) ?? 'unknown model';
  const id = str(model.id) ?? str(model.name) ?? 'model';
  const variant = str(model.variant);
  return variant ? `${id} · ${variant}` : id;
}

function normalizeModelRef(value: unknown): ModelRef | undefined {
  if (!isRecord(value)) return undefined;
  const id = str(value.id);
  const providerID = str(value.providerID);
  if (!id || !providerID) return undefined;
  const model: ModelRef = { id, providerID };
  const variant = str(value.variant) ?? (typeof value.variant === 'string' ? value.variant : undefined);
  if (variant) model.variant = variant;
  return model;
}

/* ------------------------------------------------------------------ */
/* Hydrated message normalization                                      */
/* ------------------------------------------------------------------ */

export function normalizeAssistantBlocks(content: unknown): AssistantBlockView[] {
  if (!Array.isArray(content)) return [];
  const blocks: AssistantBlockView[] = [];
  let textOrdinal = 0;
  let reasoningOrdinal = 0;
  content.forEach((entry, index) => {
    if (!isRecord(entry)) return;
    const type = str(entry.type);
    if (type === 'text') {
      const block: TextBlockView = {
        kind: 'text',
        ordinal: textOrdinal++,
        text: str(entry.text) ?? '',
      };
      const state = str(entry.state);
      if (state === 'streaming' || state === 'pending') block.streaming = true;
      if (isRecord(entry.time)) {
        const created = num(entry.time.created);
        const completed = num(entry.time.completed);
        block.time = {};
        if (created !== undefined) block.time.created = created;
        if (completed !== undefined) block.time.completed = completed;
      }
      blocks.push(block);
      return;
    }
    if (type === 'reasoning') {
      const block: ReasoningBlockView = {
        kind: 'reasoning',
        ordinal: reasoningOrdinal++,
        text: str(entry.text) ?? '',
      };
      const state = str(entry.state);
      if (state === 'streaming' || state === 'pending') block.streaming = true;
      if (isRecord(entry.time)) {
        const created = num(entry.time.created);
        const completed = num(entry.time.completed);
        block.time = {};
        if (created !== undefined) block.time.created = created;
        if (completed !== undefined) block.time.completed = completed;
      }
      blocks.push(block);
      return;
    }
    if (type === 'tool') {
      const callId = str(entry.id) ?? `call_${index}`;
      const time = normalizeMessageTime(entry.time);
      const block: NormalizedToolBlock = {
        kind: 'tool',
        callId,
        name: str(entry.name) ?? 'tool',
        executed: bool(entry.executed),
        state: normalizeToolState(entry.state, entry),
        time,
      };
      if (time?.created !== undefined) block.createdAt = time.created;
      if (time?.ran !== undefined) block.startedAt = time.ran;
      if (time?.completed !== undefined) block.completedAt = time.completed;
      blocks.push(block);
    }
  });
  return blocks;
}

function normalizeRetry(value: unknown): RetryInfoView | undefined {
  if (!isRecord(value)) return undefined;
  const retry: RetryInfoView = {};
  const attempt = num(value.attempt);
  const at = num(value.at);
  const error = normalizeError(value.error);
  if (attempt !== undefined) retry.attempt = attempt;
  if (at !== undefined) retry.at = at;
  if (error) retry.error = error;
  return Object.keys(retry).length ? retry : undefined;
}

export function normalizeMessage(raw: unknown, fallbackIndex = 0): TranscriptItem | null {
  if (!isRecord(raw)) return null;
  const type = str(raw.type);
  if (!type) return null;
  const id = str(raw.id) ?? `msg-${fallbackIndex}`;
  const time = createdTime(raw.time);

  switch (type) {
    case 'user': {
      return {
        kind: 'user',
        id,
        time,
        text: str(raw.text) ?? '',
        files: normalizePromptFiles(raw.files),
      };
    }
    case 'assistant': {
      const blocks = normalizeAssistantBlocks(raw.content);
      const finish = str(raw.finish);
      const error = normalizeError(raw.error);
      const timeObj = isRecord(raw.time) ? raw.time : undefined;
      const timeCompleted = timeObj ? num(timeObj.completed) : undefined;
      const streaming = blocks.some((block) =>
        block.kind === 'tool'
          ? block.state.status === 'streaming' || block.state.status === 'running'
          : Boolean(block.streaming),
      );
      const item: AssistantTranscriptItem = {
        kind: 'assistant',
        id,
        time,
        blocks,
        streaming,
      };
      const agent = str(raw.agent);
      const model = normalizeModelRef(raw.model);
      const rawFinish = str(raw.rawFinish);
      const retry = normalizeRetry(raw.retry);
      if (agent) item.agent = agent;
      if (model) item.model = model;
      if (finish) item.finish = finish;
      if (rawFinish) item.rawFinish = rawFinish;
      if (error) item.error = error;
      if (retry) item.retry = retry;
      if (timeCompleted !== undefined) item.timeCompleted = timeCompleted;
      return item;
    }
    case 'synthetic': {
      return {
        kind: 'notice',
        id,
        noticeType: 'synthetic',
        time,
        text: str(raw.text) ?? '',
        description: str(raw.description),
        raw,
      };
    }
    case 'system': {
      return {
        kind: 'notice',
        id,
        noticeType: 'system',
        time,
        text: str(raw.text) ?? '',
        description: str(raw.description),
        raw,
      };
    }
    case 'skill': {
      return {
        kind: 'notice',
        id,
        noticeType: 'skill',
        time,
        text: str(raw.text) ?? '',
        skill: str(raw.skill),
        name: str(raw.name),
        raw,
      };
    }
    case 'shell': {
      const shellId = str(raw.shellID) ?? str(raw.shellId) ?? id;
      const status = str(raw.status) ?? 'running';
      const exit = num(raw.exit);
      const output = normalizeShellOutput(raw.output);
      const item: ShellTranscriptItem = {
        kind: 'shell',
        id,
        shellId,
        time,
        command: str(raw.command) ?? '',
        status,
      };
      if (exit !== undefined) item.exit = exit;
      if (output) item.output = output;
      return item;
    }
    case 'agent-switched': {
      const agent = str(raw.agent) ?? 'agent';
      const previous = str(raw.previous);
      return {
        kind: 'marker',
        id,
        markerType: 'agent',
        time,
        label: `Agent → ${agent}`,
        detail: previous ? `Previously ${previous}` : undefined,
      };
    }
    case 'model-switched': {
      const label = `Model → ${modelLabel(raw.model)}`;
      const previous = raw.previous;
      return {
        kind: 'marker',
        id,
        markerType: 'model',
        time,
        label,
        detail: previous !== undefined ? `Previously ${modelLabel(previous)}` : undefined,
      };
    }
    case 'location-switched': {
      const location = isRecord(raw.location) ? raw.location : {};
      const directory = str(location.directory) ?? str(raw.directory);
      return {
        kind: 'marker',
        id,
        markerType: 'location',
        time,
        label: `Moved → ${directory ? basename(directory) || directory : 'project'}`,
        detail: directory,
      };
    }
    case 'compaction': {
      const item: CompactionTranscriptItem = {
        kind: 'compaction',
        id,
        time,
        status: str(raw.status) ?? 'running',
        reason: str(raw.reason),
        summary: str(raw.summary) ?? str(raw.text),
        error: normalizeError(raw.error),
      };
      return item;
    }
    case 'idle': {
      const metadata = isRecord(raw.metadata) ? raw.metadata : undefined;
      const item: IdleTranscriptItem = {
        kind: 'idle',
        id,
        time,
        outcome: str(raw.outcome) ?? 'succeeded',
        error: normalizeError(raw.error),
        reason: str(raw.reason) ?? (metadata ? str(metadata.reason) : undefined),
      };
      return item;
    }
    default: {
      return {
        kind: 'notice',
        id,
        noticeType: 'unknown',
        time,
        text: '',
        description: undefined,
        raw,
      };
    }
  }
}

export function normalizeMessages(messages: unknown[]): TranscriptItem[] {
  const result: TranscriptItem[] = [];
  messages.forEach((raw, index) => {
    const item = normalizeMessage(raw, index);
    if (item) result.push(item);
  });
  return result;
}

/** Convenience wrapper for callers holding typed SessionMessage[]. */
export function normalizeHydratedMessages(messages: SessionMessage[]): TranscriptItem[] {
  return normalizeMessages(messages as unknown[]);
}

/* ------------------------------------------------------------------ */
/* Live SSE projection reducer                                         */
/* ------------------------------------------------------------------ */

export interface LiveTextBlock {
  kind: 'text' | 'reasoning';
  ordinal: number;
  text: string;
  streaming: boolean;
  ended: boolean;
  time?: { created?: number; completed?: number };
}

export type LiveBlock = LiveTextBlock | NormalizedToolBlock;

export interface LiveStep {
  id: string;
  agent?: string;
  model?: ModelRef;
  blockMap: Record<string, LiveBlock>;
  blockOrder: string[];
  startedAt: number;
  ended: boolean;
  failed: boolean;
  streaming: boolean;
  finish?: string;
  rawFinish?: string;
  error?: NormalizedError;
  cost?: number;
  tokens?: TokenUsage;
  completedAt?: number;
}

export interface LiveCompaction {
  startedAt: number;
  status: 'running' | 'completed' | 'failed';
  reason?: string;
  summary?: string;
  error?: NormalizedError;
  endedAt?: number;
}

export interface LiveRetry {
  assistantMessageID?: string;
  attempt?: number;
  at?: number;
  error?: NormalizedError;
}

export interface LiveShell {
  shellId: string;
  command: string;
  status: string;
  exit?: number;
  output?: NormalizedShellOutput;
  startedAt: number;
  updatedAt: number;
}

export interface LiveExecutionFailure {
  at: number;
  error?: NormalizedError;
}

export interface LiveInterruption {
  at: number;
  reason?: string;
}

export interface LiveProjectionState {
  steps: Record<string, LiveStep>;
  stepOrder: string[];
  running: boolean;
  status: unknown;
  retry: LiveRetry | null;
  compaction: LiveCompaction | null;
  shells: Record<string, LiveShell>;
  shellOrder: string[];
  updatedContent: Record<string, { blocks: AssistantBlockView[]; at: number }>;
  executionFailure: LiveExecutionFailure | null;
  interrupted: LiveInterruption | null;
  lastEventAt: number;
  version: number;
}

export function createLiveProjection(): LiveProjectionState {
  return {
    steps: {},
    stepOrder: [],
    running: false,
    status: null,
    retry: null,
    compaction: null,
    shells: {},
    shellOrder: [],
    updatedContent: {},
    executionFailure: null,
    interrupted: null,
    lastEventAt: 0,
    version: 0,
  };
}

export const EMPTY_LIVE_PROJECTION: LiveProjectionState = createLiveProjection();

export function eventMatchesSession(event: EventEnvelope, sessionId: string): boolean {
  if (!sessionId) return false;
  const direct = getEventSessionId(event);
  if (direct === sessionId) return true;
  const data = isRecord(event.data) ? event.data : {};
  if (event.type === 'form.created') {
    const candidate = isRecord(data.form) ? data.form : data;
    return candidate.sessionID === sessionId;
  }
  if (event.type === 'permission.asked') {
    return data.sessionID === sessionId;
  }
  return false;
}

function cloneState(state: LiveProjectionState): LiveProjectionState {
  return {
    ...state,
    steps: { ...state.steps },
    stepOrder: [...state.stepOrder],
    shells: { ...state.shells },
    shellOrder: [...state.shellOrder],
    updatedContent: { ...state.updatedContent },
  };
}

function createStep(id: string, at: number): LiveStep {
  return {
    id,
    blockMap: {},
    blockOrder: [],
    startedAt: at,
    ended: false,
    failed: false,
    streaming: true,
  };
}

function cloneStep(step: LiveStep): LiveStep {
  return { ...step, blockMap: { ...step.blockMap }, blockOrder: [...step.blockOrder] };
}

function ensureStep(work: LiveProjectionState, id: string, at: number): LiveStep {
  const existing = work.steps[id];
  if (existing) {
    const cloned = cloneStep(existing);
    work.steps[id] = cloned;
    return cloned;
  }
  const created = createStep(id, at);
  work.steps[id] = created;
  work.stepOrder.push(id);
  return created;
}

function ensureTextBlock(
  step: LiveStep,
  kind: 'text' | 'reasoning',
  ordinal: number,
  at: number,
): LiveTextBlock {
  const key = `${kind}:${ordinal}`;
  const existing = step.blockMap[key];
  if (existing && existing.kind === kind) {
    const cloned: LiveTextBlock = { ...existing };
    step.blockMap[key] = cloned;
    return cloned;
  }
  const created: LiveTextBlock = {
    kind,
    ordinal,
    text: '',
    streaming: true,
    ended: false,
    time: { created: at },
  };
  step.blockMap[key] = created;
  step.blockOrder.push(key);
  return created;
}

function ensureToolBlock(
  step: LiveStep,
  callId: string,
  name: string | undefined,
  at: number,
): NormalizedToolBlock {
  const key = `tool:${callId}`;
  const existing = step.blockMap[key];
  if (existing && existing.kind === 'tool') {
    const cloned: NormalizedToolBlock = {
      ...existing,
      name: name ?? existing.name,
      state: { ...existing.state },
    };
    step.blockMap[key] = cloned;
    return cloned;
  }
  const created: NormalizedToolBlock = {
    kind: 'tool',
    callId,
    name: name ?? 'tool',
    state: { status: 'streaming', rawInput: '' },
    createdAt: at,
  };
  step.blockMap[key] = created;
  step.blockOrder.push(key);
  return created;
}

function clearRetry(work: LiveProjectionState): void {
  if (work.retry) work.retry = null;
}

function markStepEnded(step: LiveStep, at: number, finish?: string): void {
  step.ended = true;
  step.streaming = false;
  if (finish !== undefined) step.finish = finish;
  if (step.completedAt === undefined) step.completedAt = at;
  for (const key of step.blockOrder) {
    const block = step.blockMap[key];
    if (block && block.kind !== 'tool') {
      if (block.streaming) {
        step.blockMap[key] = { ...block, streaming: false };
      }
    }
  }
}

function stopStepStreaming(step: LiveStep): void {
  step.streaming = false;
  for (const key of step.blockOrder) {
    const block = step.blockMap[key];
    if (block && block.kind !== 'tool' && block.streaming) {
      step.blockMap[key] = { ...block, streaming: false };
    }
  }
}

function parseShellPayload(
  data: Record<string, unknown>,
  at: number,
): { shellId: string; command: string; status: string; exit?: number; output?: NormalizedShellOutput } | null {
  const shellRaw = isRecord(data.shell) ? data.shell : data;
  const shellId =
    str(shellRaw.id) ??
    str(shellRaw.shellID) ??
    str(shellRaw.shellId) ??
    str(data.shellID) ??
    str(data.shellId);
  if (!shellId) return null;
  const output =
    normalizeShellOutput(data.output) ??
    normalizeShellOutput(shellRaw.output);
  const exit = num(shellRaw.exit) ?? num(data.exit);
  const result: {
    shellId: string;
    command: string;
    status: string;
    exit?: number;
    output?: NormalizedShellOutput;
  } = {
    shellId,
    command: str(shellRaw.command) ?? str(data.command) ?? '',
    status: str(shellRaw.status) ?? str(data.status) ?? 'running',
  };
  if (exit !== undefined) result.exit = exit;
  if (output) result.output = output;
  void at;
  return result;
}

/**
 * Applies a single session SSE event to the live projection. Unknown or
 * unrelated event types return the previous state reference unchanged.
 */
export function applyLiveEvent(state: LiveProjectionState, event: EventEnvelope): LiveProjectionState {
  if (!event || typeof event.type !== 'string') return state;
  const type = event.type;
  const data = isRecord(event.data) ? event.data : {};
  const at = num(event.created) ?? Date.now();
  const work = cloneState(state);
  let handled = false;

  switch (type) {
    case 'session.step.started': {
      const messageId = str(data.assistantMessageID) ?? str(data.messageID);
      if (!messageId) break;
      const step = ensureStep(work, messageId, at);
      const agent = str(data.agent);
      const model = normalizeModelRef(data.model);
      if (agent) step.agent = agent;
      if (model) step.model = model;
      step.startedAt = at;
      step.streaming = true;
      step.ended = false;
      step.failed = false;
      work.running = true;
      handled = true;
      break;
    }
    case 'session.step.streamed': {
      handled = false;
      break;
    }
    case 'session.step.ended': {
      const messageId = str(data.assistantMessageID) ?? str(data.messageID);
      if (!messageId) break;
      const step = ensureStep(work, messageId, at);
      const finish = str(data.finish);
      markStepEnded(step, at, finish);
      step.rawFinish = str(data.rawFinish);
      const cost = num(data.cost);
      if (cost !== undefined) step.cost = cost;
      if (isRecord(data.tokens)) step.tokens = data.tokens as unknown as TokenUsage;
      clearRetry(work);
      handled = true;
      break;
    }
    case 'session.step.failed': {
      const messageId = str(data.assistantMessageID) ?? str(data.messageID);
      if (!messageId) break;
      const step = ensureStep(work, messageId, at);
      markStepEnded(step, at, str(data.finish) ?? step.finish ?? 'error');
      step.failed = true;
      step.streaming = false;
      step.error = normalizeError(data.error) ?? { message: 'The reply failed.' };
      step.rawFinish = str(data.rawFinish);
      clearRetry(work);
      handled = true;
      break;
    }
    case 'session.text.started': {
      const messageId = str(data.assistantMessageID) ?? str(data.messageID);
      const ordinal = num(data.ordinal);
      if (!messageId || ordinal === undefined) break;
      const step = ensureStep(work, messageId, at);
      const previous = step.blockMap[`text:${ordinal}`];
      if (!previous || previous.kind !== 'text') {
        const block = ensureTextBlock(step, 'text', ordinal, at);
        block.text = '';
        block.streaming = true;
        block.ended = false;
      } else {
        step.blockMap[`text:${ordinal}`] = {
          ...previous,
          streaming: true,
          ended: false,
          time: { ...(previous.time ?? {}), created: previous.time?.created ?? at },
        };
      }
      step.streaming = true;
      work.running = true;
      clearRetry(work);
      handled = true;
      break;
    }
    case 'session.text.delta': {
      const messageId = str(data.assistantMessageID) ?? str(data.messageID);
      const ordinal = num(data.ordinal);
      const delta = str(data.delta) ?? '';
      if (!messageId || ordinal === undefined) break;
      const step = ensureStep(work, messageId, at);
      const block = ensureTextBlock(step, 'text', ordinal, at);
      step.blockMap[`text:${ordinal}`] = {
        ...block,
        text: `${block.text}${delta}`,
        streaming: true,
        ended: false,
      };
      clearRetry(work);
      handled = true;
      break;
    }
    case 'session.text.ended': {
      const messageId = str(data.assistantMessageID) ?? str(data.messageID);
      const ordinal = num(data.ordinal);
      if (!messageId || ordinal === undefined) break;
      const step = ensureStep(work, messageId, at);
      const block = ensureTextBlock(step, 'text', ordinal, at);
      const authoritative = str(data.text);
      step.blockMap[`text:${ordinal}`] = {
        ...block,
        text: authoritative !== undefined ? authoritative : block.text,
        streaming: false,
        ended: true,
        time: { ...(block.time ?? {}), completed: at },
      };
      handled = true;
      break;
    }
    case 'session.reasoning.started': {
      const messageId = str(data.assistantMessageID) ?? str(data.messageID);
      const ordinal = num(data.ordinal);
      if (!messageId || ordinal === undefined) break;
      const step = ensureStep(work, messageId, at);
      const previous = step.blockMap[`reasoning:${ordinal}`];
      if (!previous || previous.kind !== 'reasoning') {
        const block = ensureTextBlock(step, 'reasoning', ordinal, at);
        block.text = '';
        block.streaming = true;
        block.ended = false;
      } else {
        step.blockMap[`reasoning:${ordinal}`] = {
          ...previous,
          streaming: true,
          ended: false,
        };
      }
      step.streaming = true;
      work.running = true;
      clearRetry(work);
      handled = true;
      break;
    }
    case 'session.reasoning.delta': {
      const messageId = str(data.assistantMessageID) ?? str(data.messageID);
      const ordinal = num(data.ordinal);
      const delta = str(data.delta) ?? '';
      if (!messageId || ordinal === undefined) break;
      const step = ensureStep(work, messageId, at);
      const block = ensureTextBlock(step, 'reasoning', ordinal, at);
      step.blockMap[`reasoning:${ordinal}`] = {
        ...block,
        text: `${block.text}${delta}`,
        streaming: true,
        ended: false,
      };
      clearRetry(work);
      handled = true;
      break;
    }
    case 'session.reasoning.ended': {
      const messageId = str(data.assistantMessageID) ?? str(data.messageID);
      const ordinal = num(data.ordinal);
      if (!messageId || ordinal === undefined) break;
      const step = ensureStep(work, messageId, at);
      const block = ensureTextBlock(step, 'reasoning', ordinal, at);
      const authoritative = str(data.text);
      step.blockMap[`reasoning:${ordinal}`] = {
        ...block,
        text: authoritative !== undefined ? authoritative : block.text,
        streaming: false,
        ended: true,
        time: { ...(block.time ?? {}), completed: at },
      };
      handled = true;
      break;
    }
    case 'session.tool.input.started': {
      const messageId = str(data.assistantMessageID) ?? str(data.messageID);
      const callId = str(data.id) ?? str(data.callId);
      if (!messageId || !callId) break;
      const step = ensureStep(work, messageId, at);
      const block = ensureToolBlock(step, callId, str(data.name), at);
      step.blockMap[`tool:${callId}`] = {
        ...block,
        name: str(data.name) ?? block.name,
        state: {
          ...block.state,
          status: 'streaming',
          rawInput: block.state.rawInput ?? '',
        },
        createdAt: block.createdAt ?? at,
      };
      step.streaming = true;
      work.running = true;
      clearRetry(work);
      handled = true;
      break;
    }
    case 'session.tool.input.delta': {
      const messageId = str(data.assistantMessageID) ?? str(data.messageID);
      const callId = str(data.id) ?? str(data.callId);
      const delta = str(data.delta) ?? '';
      if (!messageId || !callId) break;
      const step = ensureStep(work, messageId, at);
      const block = ensureToolBlock(step, callId, str(data.name), at);
      step.blockMap[`tool:${callId}`] = {
        ...block,
        state: {
          ...block.state,
          status: 'streaming',
          rawInput: `${block.state.rawInput ?? ''}${delta}`,
        },
      };
      clearRetry(work);
      handled = true;
      break;
    }
    case 'session.tool.input.ended': {
      const messageId = str(data.assistantMessageID) ?? str(data.messageID);
      const callId = str(data.id) ?? str(data.callId);
      if (!messageId || !callId) break;
      const step = ensureStep(work, messageId, at);
      const block = ensureToolBlock(step, callId, str(data.name), at);
      const text = str(data.text) ?? str(data.input) ?? block.state.rawInput ?? '';
      step.blockMap[`tool:${callId}`] = {
        ...block,
        name: str(data.name) ?? block.name,
        state: {
          ...block.state,
          status: 'streaming',
          rawInput: text,
        },
      };
      handled = true;
      break;
    }
    case 'session.tool.called': {
      const messageId = str(data.assistantMessageID) ?? str(data.messageID);
      const callId = str(data.id) ?? str(data.callId);
      if (!messageId || !callId) break;
      const step = ensureStep(work, messageId, at);
      const block = ensureToolBlock(step, callId, str(data.name), at);
      const fromState = isRecord(data.state) ? normalizeToolState(data.state) : undefined;
      const input = isRecord(data.input) ? data.input : fromState?.input;
      const status: ToolStatus =
        fromState && fromState.status !== 'streaming' ? fromState.status : 'running';
      const rawInput =
        block.state.rawInput ??
        (input ? safeJsonStringify(input) : typeof data.input === 'string' ? data.input : undefined);
      const nextState: NormalizedToolState = {
        ...(fromState ?? {}),
        status,
      };
      if (input) nextState.input = input;
      if (rawInput !== undefined) nextState.rawInput = rawInput;
      if (fromState?.metadata) nextState.metadata = fromState.metadata;
      if (fromState?.content) nextState.content = fromState.content;
      if (fromState?.error) nextState.error = fromState.error;
      step.blockMap[`tool:${callId}`] = {
        ...block,
        name: str(data.name) ?? block.name,
        executed: bool(data.executed) ?? block.executed,
        state: nextState,
        startedAt: block.startedAt ?? at,
      };
      clearRetry(work);
      handled = true;
      break;
    }
    case 'session.tool.progress': {
      const messageId = str(data.assistantMessageID) ?? str(data.messageID);
      const callId = str(data.id) ?? str(data.callId);
      if (!messageId || !callId) break;
      const step = ensureStep(work, messageId, at);
      const block = ensureToolBlock(step, callId, str(data.name), at);
      const metadata = isRecord(data.metadata) ? data.metadata : undefined;
      const baseStatus = block.state.status === 'streaming' ? 'running' : block.state.status;
      step.blockMap[`tool:${callId}`] = {
        ...block,
        state: {
          ...block.state,
          status: baseStatus,
          metadata,
        },
      };
      clearRetry(work);
      handled = true;
      break;
    }
    case 'session.tool.success': {
      const messageId = str(data.assistantMessageID) ?? str(data.messageID);
      const callId = str(data.id) ?? str(data.callId);
      if (!messageId || !callId) break;
      const step = ensureStep(work, messageId, at);
      const block = ensureToolBlock(step, callId, str(data.name), at);
      const nextState: NormalizedToolState = {
        ...block.state,
        status: 'completed',
        content: normalizeToolContent(data.content),
        metadata: isRecord(data.metadata) ? data.metadata : block.state.metadata,
      };
      delete nextState.error;
      if (!nextState.input && block.state.rawInput) {
        const parsed = tryParseObject(block.state.rawInput);
        if (parsed) nextState.input = parsed;
      }
      step.blockMap[`tool:${callId}`] = {
        ...block,
        name: str(data.name) ?? block.name,
        executed: bool(data.executed) ?? block.executed,
        state: nextState,
        completedAt: at,
      };
      handled = true;
      break;
    }
    case 'session.tool.failed': {
      const messageId = str(data.assistantMessageID) ?? str(data.messageID);
      const callId = str(data.id) ?? str(data.callId);
      if (!messageId || !callId) break;
      const step = ensureStep(work, messageId, at);
      const block = ensureToolBlock(step, callId, str(data.name), at);
      const nextState: NormalizedToolState = {
        ...block.state,
        status: 'error',
        error: normalizeError(data.error) ?? { message: 'The tool call failed.' },
      };
      if (data.content !== undefined) nextState.content = normalizeToolContent(data.content);
      if (isRecord(data.metadata)) nextState.metadata = data.metadata;
      if (!nextState.input && block.state.rawInput) {
        const parsed = tryParseObject(block.state.rawInput);
        if (parsed) nextState.input = parsed;
      }
      step.blockMap[`tool:${callId}`] = {
        ...block,
        name: str(data.name) ?? block.name,
        executed: bool(data.executed) ?? block.executed,
        state: nextState,
        completedAt: at,
      };
      handled = true;
      break;
    }
    case 'session.execution.started': {
      work.running = true;
      work.executionFailure = null;
      work.interrupted = null;
      work.retry = null;
      work.status = { type: 'running' };
      handled = true;
      break;
    }
    case 'session.execution.succeeded': {
      work.running = false;
      work.retry = null;
      work.status = null;
      stopActiveSteps(work);
      handled = true;
      break;
    }
    case 'session.execution.failed': {
      work.running = false;
      work.retry = null;
      work.status = null;
      const error = normalizeError(data.error) ?? { message: 'The run failed.' };
      work.executionFailure = { at, error };
      markActiveStepFailed(work, at, error);
      handled = true;
      break;
    }
    case 'session.execution.interrupted': {
      work.running = false;
      work.retry = null;
      work.status = null;
      work.interrupted = { at, reason: str(data.reason) };
      stopActiveStepStreams(work);
      handled = true;
      break;
    }
    case 'session.status': {
      const status = isRecord(data.status) ? data.status : isRecord(data) ? data : null;
      if (!status) break;
      const statusType = str(status.type);
      if (!statusType) break;
      if (statusType === 'idle') {
        work.running = false;
        work.status = null;
        work.retry = null;
        stopActiveSteps(work);
      } else if (statusType === 'busy' || statusType === 'running') {
        work.running = true;
        work.status = status;
      } else if (statusType === 'retry') {
        const attempt = num(status.attempt);
        const next = num(status.next) ?? num(status.at);
        const message = str(status.message);
        work.retry = {
          attempt,
          at: next,
          error: message ? { message } : undefined,
        };
        work.status = status;
      } else {
        work.status = status;
      }
      handled = true;
      break;
    }
    case 'session.idle': {
      work.running = false;
      work.status = null;
      work.retry = null;
      stopActiveSteps(work);
      handled = true;
      break;
    }
    case 'session.retry.scheduled': {
      const error = normalizeError(data.error);
      work.retry = {
        assistantMessageID: str(data.assistantMessageID) ?? str(data.messageID),
        attempt: num(data.attempt),
        at: num(data.at) ?? num(data.next),
        error,
      };
      handled = true;
      break;
    }
    case 'session.compaction.started': {
      work.compaction = {
        startedAt: at,
        status: 'running',
        reason: str(data.reason),
      };
      handled = true;
      break;
    }
    case 'session.compaction.ended': {
      const previous = work.compaction;
      work.compaction = {
        startedAt: previous?.startedAt ?? at,
        status: 'completed',
        reason: str(data.reason) ?? previous?.reason,
        summary: str(data.text) ?? str(data.summary) ?? previous?.summary ?? '',
        endedAt: at,
      };
      handled = true;
      break;
    }
    case 'session.compaction.failed': {
      const previous = work.compaction;
      work.compaction = {
        startedAt: previous?.startedAt ?? at,
        status: 'failed',
        reason: str(data.reason) ?? previous?.reason,
        error: normalizeError(data.error) ?? { message: 'Compaction failed.' },
        endedAt: at,
      };
      handled = true;
      break;
    }
    case 'session.shell.started': {
      const parsed = parseShellPayload(data, at);
      if (!parsed) break;
      const existing = work.shells[parsed.shellId];
      work.shells[parsed.shellId] = {
        ...parsed,
        startedAt: existing?.startedAt ?? at,
        updatedAt: at,
      };
      if (!existing) work.shellOrder.push(parsed.shellId);
      handled = true;
      break;
    }
    case 'session.shell.ended': {
      const parsed = parseShellPayload(data, at);
      if (!parsed) break;
      const existing = work.shells[parsed.shellId];
      const merged: LiveShell = {
        shellId: parsed.shellId,
        command: parsed.command || existing?.command || '',
        status: str(parsed.status) && parsed.status !== 'running' ? parsed.status : existing?.status ?? parsed.status,
        output: parsed.output ?? existing?.output,
        startedAt: existing?.startedAt ?? at,
        updatedAt: at,
      };
      const exit = parsed.exit ?? existing?.exit;
      if (exit !== undefined) merged.exit = exit;
      work.shells[parsed.shellId] = merged;
      if (!existing) work.shellOrder.push(parsed.shellId);
      handled = true;
      break;
    }
    case 'session.message.content.updated': {
      const messageId = str(data.messageID) ?? str(data.messageId);
      if (!messageId) break;
      const blocks = normalizeAssistantBlocks(data.content);
      work.updatedContent[messageId] = { blocks, at };
      handled = true;
      break;
    }
    default:
      break;
  }

  if (!handled) return state;
  work.lastEventAt = at;
  work.version = state.version + 1;
  return work;
}

function safeJsonStringify(value: unknown): string {
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function tryParseObject(text: string): Record<string, unknown> | undefined {
  try {
    const parsed: unknown = JSON.parse(text);
    return isRecord(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

function stopActiveSteps(work: LiveProjectionState): void {
  for (const id of work.stepOrder) {
    const step = work.steps[id];
    if (!step) continue;
    if (!step.ended) {
      step.ended = true;
      if (step.completedAt === undefined) step.completedAt = work.lastEventAt;
    }
    if (step.streaming) {
      const cloned = cloneStep(step);
      stopStepStreaming(cloned);
      work.steps[id] = cloned;
    }
  }
}

function stopActiveStepStreams(work: LiveProjectionState): void {
  for (const id of work.stepOrder) {
    const step = work.steps[id];
    if (!step) continue;
    if (!step.ended) {
      const cloned = cloneStep(step);
      cloned.ended = true;
      cloned.streaming = false;
      if (cloned.completedAt === undefined) cloned.completedAt = work.lastEventAt;
      stopStepStreaming(cloned);
      work.steps[id] = cloned;
    } else if (step.streaming) {
      const cloned = cloneStep(step);
      stopStepStreaming(cloned);
      work.steps[id] = cloned;
    }
  }
}

function markActiveStepFailed(work: LiveProjectionState, at: number, error: NormalizedError): void {
  const order = work.stepOrder;
  for (let index = order.length - 1; index >= 0; index -= 1) {
    const id = order[index];
    const step = work.steps[id];
    if (!step) continue;
    if (!step.ended) {
      const cloned = cloneStep(step);
      markStepEnded(cloned, at, cloned.finish ?? 'error');
      cloned.failed = true;
      cloned.error = cloned.error ?? error;
      work.steps[id] = cloned;
      return;
    }
  }
}

/* ------------------------------------------------------------------ */
/* Merging hydrated transcript with live projection                    */
/* ------------------------------------------------------------------ */

const TOOL_STATUS_RANK: Record<ToolStatus, number> = {
  streaming: 0,
  running: 1,
  completed: 2,
  error: 2,
};

function blockKey(block: AssistantBlockView): string {
  if (block.kind === 'tool') return `tool:${block.callId}`;
  return `${block.kind}:${block.ordinal}`;
}

function mergeAssistantBlocks(
  hydrated: AssistantBlockView[],
  live: AssistantBlockView[],
): AssistantBlockView[] {
  const result = [...hydrated];
  const indexByKey = new Map<string, number>();
  result.forEach((block, index) => indexByKey.set(blockKey(block), index));

  for (const liveBlock of live) {
    const key = blockKey(liveBlock);
    const existingIndex = indexByKey.get(key);
    if (existingIndex === undefined) {
      indexByKey.set(key, result.length);
      result.push(liveBlock);
      continue;
    }
    const existing = result[existingIndex];
    if (liveBlock.kind === 'tool' && existing.kind === 'tool') {
      const liveRank = TOOL_STATUS_RANK[liveBlock.state.status];
      const hydratedRank = TOOL_STATUS_RANK[existing.state.status];
      const liveHasDetails = Boolean(
        liveBlock.state.content?.length ||
          liveBlock.state.error ||
          liveBlock.state.metadata ||
          liveBlock.state.input,
      );
      const hydratedHasDetails = Boolean(
        existing.state.content?.length ||
          existing.state.error ||
          existing.state.metadata ||
          existing.state.input,
      );
      const sameStreamingLonger =
        liveBlock.state.status === 'streaming' &&
        (liveBlock.state.rawInput?.length ?? 0) >= (existing.state.rawInput?.length ?? 0);
      const preferLive =
        liveRank > hydratedRank ||
        (liveRank === hydratedRank &&
          (sameStreamingLonger ||
            (liveBlock.state.status === 'error' && !existing.state.error) ||
            (liveHasDetails && !hydratedHasDetails)));
      if (preferLive) result[existingIndex] = liveBlock;
      continue;
    }
    if (
      (liveBlock.kind === 'text' || liveBlock.kind === 'reasoning') &&
      existing.kind === liveBlock.kind
    ) {
      if (
        liveBlock.ended ||
        liveBlock.streaming ||
        liveBlock.text.length >= existing.text.length ||
        liveBlock.text.startsWith(existing.text)
      ) {
        result[existingIndex] = liveBlock;
      }
      continue;
    }
    result[existingIndex] = liveBlock;
  }
  return result;
}

function blocksFromLiveStep(step: LiveStep): AssistantBlockView[] {
  const result: AssistantBlockView[] = [];
  for (const key of step.blockOrder) {
    const block = step.blockMap[key];
    if (!block) continue;
    if (block.kind === 'tool') {
      result.push({ ...block, state: { ...block.state } });
    } else {
      result.push({ ...block });
    }
  }
  return result;
}

function liveStepStreaming(step: LiveStep, blocks: AssistantBlockView[]): boolean {
  if (!step.ended && !step.failed) return true;
  return blocks.some((block) =>
    block.kind === 'tool'
      ? block.state.status === 'streaming' || block.state.status === 'running'
      : Boolean(block.streaming),
  );
}

function appendExtras(items: TranscriptItem[], extras: Array<{ time: number; order: number; item: TranscriptItem }>): TranscriptItem[] {
  if (!extras.length) return items;
  extras.sort((a, b) => (a.time === b.time ? a.order - b.order : a.time - b.time));
  return [...items, ...extras.map((entry) => entry.item)];
}

export interface MergeOptions {
  /** Timestamp of the last hydration/refetch (used to suppress duplicate ephemeral rows). */
  hydratedAt?: number | null;
}

export function buildTranscriptItems(
  messages: SessionMessage[],
  live: LiveProjectionState,
  options: MergeOptions = {},
): TranscriptItem[] {
  const hydratedAt = options.hydratedAt ?? null;
  const items = normalizeHydratedMessages(messages);
  let extraOrder = 0;
  const extras: Array<{ time: number; order: number; item: TranscriptItem }> = [];

  // Apply message.content.updated events onto hydrated assistant messages.
  if (Object.keys(live.updatedContent).length) {
    for (let index = 0; index < items.length; index += 1) {
      const item = items[index];
      if (item.kind !== 'assistant') continue;
      const updated = live.updatedContent[item.id];
      if (!updated) continue;
      const streaming = updated.blocks.some((block) =>
        block.kind === 'tool'
          ? block.state.status === 'streaming' || block.state.status === 'running'
          : Boolean(block.streaming),
      );
      items[index] = { ...item, blocks: updated.blocks, streaming };
    }
  }

  const indexById = new Map<string, number>();
  items.forEach((item, index) => {
    indexById.set(item.id, index);
  });

  // Merge live assistant steps.
  for (const stepId of live.stepOrder) {
    const step = live.steps[stepId];
    if (!step) continue;
    const liveBlocks = blocksFromLiveStep(step);
    const hydratedIndex = indexById.get(stepId);
    if (hydratedIndex !== undefined) {
      const hydratedItem = items[hydratedIndex];
      if (hydratedItem.kind !== 'assistant') continue;
      const hydratedComplete = Boolean(
        hydratedItem.finish || hydratedItem.timeCompleted || hydratedItem.error,
      );
      if (hydratedComplete && hydratedItem.blocks.length > 0) {
        // Hydration is authoritative once the step is complete.
        continue;
      }
      const mergedBlocks = mergeAssistantBlocks(hydratedItem.blocks, liveBlocks);
      const merged: AssistantTranscriptItem = {
        ...hydratedItem,
        blocks: mergedBlocks,
        agent: step.agent ?? hydratedItem.agent,
        model: step.model ?? hydratedItem.model,
        finish: step.finish ?? hydratedItem.finish,
        rawFinish: step.rawFinish ?? hydratedItem.rawFinish,
        error: step.error ?? hydratedItem.error,
        streaming: liveStepStreaming(step, mergedBlocks),
        timeCompleted: step.completedAt ?? hydratedItem.timeCompleted,
      };
      items[hydratedIndex] = merged;
      continue;
    }
    const blocks = liveBlocks;
    const assistant: AssistantTranscriptItem = {
      kind: 'assistant',
      id: step.id,
      time: step.startedAt,
      agent: step.agent,
      model: step.model,
      blocks,
      finish: step.finish,
      rawFinish: step.rawFinish,
      error: step.error,
      streaming: liveStepStreaming(step, blocks),
      timeCompleted: step.completedAt,
      live: true,
    };
    extras.push({ time: step.startedAt, order: extraOrder++, item: assistant });
  }

  // Merge live shell updates / additions.
  const liveShells: LiveShell[] =
    live.shellOrder.map((id) => live.shells[id]).filter(Boolean) ?? [];
  for (const shell of liveShells) {
    const hydratedIndex = items.findIndex(
      (item) => item.kind === 'shell' && item.shellId === shell.shellId,
    );
    if (hydratedIndex !== -1) {
      const existing = items[hydratedIndex] as ShellTranscriptItem;
      if (existing.status === 'running' || shell.status !== 'running') {
        if (existing.status === 'running' || shell.output || shell.exit !== undefined) {
          items[hydratedIndex] = {
            ...existing,
            command: shell.command || existing.command,
            status: shell.status && shell.status !== 'running' ? shell.status : existing.status,
            exit: shell.exit ?? existing.exit,
            output: shell.output ?? existing.output,
          };
        }
      }
      continue;
    }
    const shellItem: ShellTranscriptItem = {
      kind: 'shell',
      id: `live-shell-${shell.shellId}`,
      shellId: shell.shellId,
      time: shell.startedAt,
      command: shell.command,
      status: shell.status,
      exit: shell.exit,
      output: shell.output,
      live: true,
    };
    extras.push({ time: shell.startedAt, order: extraOrder++, item: shellItem });
  }

  // Merge live compaction state.
  if (live.compaction) {
    const liveCompaction = live.compaction;
    let lastCompactionIndex = -1;
    for (let index = items.length - 1; index >= 0; index -= 1) {
      if (items[index].kind === 'compaction') {
        lastCompactionIndex = index;
        break;
      }
    }
    const lastCompaction =
      lastCompactionIndex !== -1
        ? (items[lastCompactionIndex] as CompactionTranscriptItem)
        : null;
    if (lastCompaction && lastCompaction.status === 'running') {
      items[lastCompactionIndex] = {
        ...lastCompaction,
        status: liveCompaction.status,
        summary: liveCompaction.summary ?? lastCompaction.summary,
        error: liveCompaction.error ?? lastCompaction.error,
        reason: liveCompaction.reason ?? lastCompaction.reason,
      };
    } else if (
      !(
        lastCompaction &&
        liveCompaction.status !== 'running' &&
        lastCompaction.time >= liveCompaction.startedAt - 5000
      )
    ) {
      const compactionItem: CompactionTranscriptItem = {
        kind: 'compaction',
        id: 'live-compaction',
        time: liveCompaction.startedAt,
        status: liveCompaction.status,
        reason: liveCompaction.reason,
        summary: liveCompaction.summary,
        error: liveCompaction.error,
        live: true,
      };
      extras.push({ time: liveCompaction.startedAt, order: extraOrder++, item: compactionItem });
    }
  }

  // Ephemeral execution failure / interruption (suppressed once hydrated).
  const hasLiveStepFailure = live.stepOrder.some((id) => {
    const step = live.steps[id];
    return Boolean(step && step.failed && step.error);
  });

  if (live.executionFailure) {
    const failureTime = live.executionFailure.at;
    const hydratedHasFailure = items.some(
      (item) =>
        (item.kind === 'idle' && item.outcome === 'failed' && item.time >= failureTime - 5000) ||
        (item.kind === 'assistant' &&
          item.error &&
          (item.timeCompleted ?? item.time) >= failureTime - 5000),
    );
    if (!hasLiveStepFailure && !hydratedHasFailure) {
      const failedIdle: IdleTranscriptItem = {
        kind: 'idle',
        id: 'live-idle-failed',
        time: failureTime,
        outcome: 'failed',
        error: live.executionFailure.error,
        live: true,
      };
      extras.push({ time: failureTime, order: extraOrder++, item: failedIdle });
    }
  }

  if (live.interrupted) {
    const stopTime = live.interrupted.at;
    const hydratedHasStop = items.some(
      (item) => item.kind === 'idle' && item.outcome === 'interrupted' && item.time >= stopTime - 5000,
    );
    if (!hydratedHasStop) {
      const stoppedIdle: IdleTranscriptItem = {
        kind: 'idle',
        id: 'live-idle-interrupted',
        time: stopTime,
        outcome: 'interrupted',
        reason: live.interrupted.reason,
        live: true,
      };
      extras.push({ time: stopTime, order: extraOrder++, item: stoppedIdle });
    }
  }

  void hydratedAt;
  return appendExtras(items, extras);
}

/* ------------------------------------------------------------------ */
/* Small shared helpers for transcript rendering                       */
/* ------------------------------------------------------------------ */

export function isAssistantFailure(item: AssistantTranscriptItem): boolean {
  if (item.finish === 'content-filter' || item.finish === 'content_filter') return false;
  return Boolean(item.error) || item.finish === 'length' || item.finish === 'error';
}

export function isContentFiltered(item: AssistantTranscriptItem): boolean {
  return item.finish === 'content-filter' || item.finish === 'content_filter';
}

export function assistantFailureError(item: AssistantTranscriptItem): NormalizedError | undefined {
  if (item.error) return item.error;
  if (item.finish === 'length') {
    return { message: 'The reply stopped before it finished.' };
  }
  if (item.finish === 'error') {
    return { message: 'The reply failed.' };
  }
  return undefined;
}

export function toolInputSummary(block: NormalizedToolBlock): string {
  const input = block.state.input;
  if (input) {
    const keys = ['command', 'path', 'file', 'url', 'query', 'pattern', 'code', 'id', 'name'];
    for (const key of keys) {
      const value = input[key];
      if (typeof value === 'string' && value.trim()) {
        return key === 'url' ? value.replace(/^https?:\/\//, '') : value.trim();
      }
    }
  }
  if (block.state.rawInput) return block.state.rawInput;
  return '';
}

export function toolOutputText(content: ToolContentView[] | undefined): string {
  if (!content?.length) return '';
  return content
    .filter((entry): entry is ToolContentTextView => entry.type === 'text')
    .map((entry) => entry.text)
    .join('\n');
}

export function toolProgressText(metadata: Record<string, unknown> | undefined): string {
  if (!metadata) return '';
  for (const key of ['progress', 'output', 'stdout', 'message', 'status', 'text']) {
    const value = metadata[key];
    if (typeof value === 'string' && value.trim()) return value;
  }
  return '';
}

export function shellExitStatus(item: Pick<ShellTranscriptItem, 'status' | 'exit'>): {
  tone: 'running' | 'success' | 'attention';
  label: string;
} {
  if (item.status === 'running') return { tone: 'running', label: 'Running…' };
  if (item.status === 'exited') {
    if (item.exit === 0) return { tone: 'success', label: 'exit 0' };
    if (typeof item.exit === 'number') return { tone: 'attention', label: `exit ${item.exit}` };
    return { tone: 'success', label: 'Exited' };
  }
  if (item.status === 'timeout') return { tone: 'attention', label: 'Timed out' };
  if (item.status === 'killed') return { tone: 'attention', label: 'Stopped' };
  return { tone: 'attention', label: item.status || 'Finished' };
}

export function isShellLikeTool(name: string): boolean {
  const normalized = name.toLowerCase();
  return (
    normalized === 'shell' ||
    normalized === 'bash' ||
    normalized === 'sh' ||
    normalized === 'command' ||
    normalized === 'execute' ||
    normalized === 'terminal' ||
    normalized === 'cmd' ||
    normalized === 'powershell'
  );
}

export function toolDisplayTitle(block: NormalizedToolBlock): string {
  const name = block.name.toLowerCase();
  const input = block.state.input ?? {};
  const pathValue =
    (typeof input.path === 'string' && input.path) ||
    (typeof input.file === 'string' && input.file) ||
    (typeof input.filePath === 'string' && input.filePath) ||
    '';
  const base = pathValue ? basename(pathValue) : '';
  switch (name) {
    case 'shell':
    case 'bash':
    case 'sh':
    case 'command':
    case 'terminal':
    case 'cmd':
    case 'powershell':
      return 'Ran command';
    case 'execute':
      return 'Ran code';
    case 'read':
      return base ? `Read ${base}` : 'Read file';
    case 'edit':
      return base ? `Edited ${base}` : 'Edited file';
    case 'write':
      return base ? `Wrote ${base}` : 'Wrote file';
    case 'grep':
    case 'search': {
      const pattern = typeof input.pattern === 'string' ? input.pattern : typeof input.query === 'string' ? input.query : '';
      return pattern ? `Searched ${pattern}` : 'Searched';
    }
    case 'glob':
    case 'list':
      return 'Listed files';
    case 'webfetch':
    case 'fetch': {
      const url = typeof input.url === 'string' ? input.url : '';
      if (!url) return 'Fetched page';
      const stripped = url.replace(/^https?:\/\//, '').replace(/\/$/, '');
      return `Fetched ${stripped}`;
    }
    case 'websearch':
      return 'Searched the web';
    case 'skill': {
      const skill = typeof input.id === 'string' ? input.id : typeof input.name === 'string' ? input.name : '';
      return skill ? `Loaded skill ${skill}` : 'Loaded skill';
    }
    default: {
      const human = block.name
        .replace(/[_-]+/g, ' ')
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
        .trim();
      const title = human ? human.charAt(0).toUpperCase() + human.slice(1) : 'Tool';
      return base ? `${title} ${base}` : title;
    }
  }
}

export function toolStatusLabel(block: NormalizedToolBlock): string {
  switch (block.state.status) {
    case 'streaming':
      return 'Preparing…';
    case 'running':
      return 'Running…';
    case 'error':
      return 'Failed';
    default:
      return 'Done';
  }
}

export function toolDuration(block: NormalizedToolBlock, now = Date.now()): number | undefined {
  const start = block.startedAt ?? block.time?.ran ?? block.time?.created ?? block.createdAt;
  if (start === undefined) return undefined;
  const end = block.completedAt ?? block.time?.completed;
  if (block.state.status === 'error' || block.state.status === 'completed') {
    return end !== undefined ? Math.max(0, end - start) : undefined;
  }
  return Math.max(0, now - start);
}

export function compactJsonPreview(raw: string | undefined): string {
  if (!raw) return '';
  const lines = raw.split(/\r?\n/).filter((line) => line.trim().length > 0);
  return lines.slice(-2).join('\n');
}

export function safeStructuredError(error: StructuredError | unknown): NormalizedError | undefined {
  return normalizeError(error);
}
