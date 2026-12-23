import type { AgentInfo, ModelInfo, ModelRef, TokenUsage } from '../../shared/api/types';

/** App version shown in Settings/About (matches package.json). */
export const APP_VERSION = '0.1.0';

const INTERNAL_AGENTS = new Set(['compaction', 'title', 'summary']);

const AGENT_DISPLAY_NAMES: Record<string, string> = {
  build: 'Build',
  plan: 'Plan',
  general: 'General',
  explore: 'Explore',
};

const AGENT_BUILTIN_DESCRIPTIONS: Record<string, string> = {
  build: 'Works on your code and runs tools.',
  plan: 'Plans before making changes.',
};

function humanizeId(id: string): string {
  const spaced = id.replace(/[-_]+/g, ' ').trim();
  if (!spaced) return id;
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export function agentDisplayName(id: string, name?: string | null): string {
  const mapped = AGENT_DISPLAY_NAMES[id.toLowerCase()];
  if (mapped) return mapped;
  const trimmed = name?.trim();
  if (trimmed) return trimmed;
  return humanizeId(id);
}

export function agentDescription(agent: AgentInfo): string | undefined {
  const description = agent.description?.trim();
  if (description) return description;
  return AGENT_BUILTIN_DESCRIPTIONS[agent.id.toLowerCase()];
}

/** Visible agents only: drop hidden/internal agents and duplicates, preserve order. */
export function visibleAgents(agents: AgentInfo[]): AgentInfo[] {
  const seen = new Set<string>();
  const result: AgentInfo[] = [];
  for (const agent of agents) {
    if (!agent || typeof agent.id !== 'string' || !agent.id) continue;
    if (agent.hidden === true) continue;
    if (INTERNAL_AGENTS.has(agent.id)) continue;
    if (seen.has(agent.id)) continue;
    seen.add(agent.id);
    result.push(agent);
  }
  return result;
}

export function modelKey(providerID: string, id: string): string {
  return `${providerID}/${id}`;
}

export function modelKeyOfRef(ref: Pick<ModelRef, 'providerID' | 'id'>): string {
  return modelKey(ref.providerID, ref.id);
}

export function modelKeyOfInfo(model: Pick<ModelInfo, 'providerID' | 'id'>): string {
  return modelKey(model.providerID, model.id);
}

export function normalizedVariant(ref: Pick<ModelRef, 'variant'> | null | undefined): string {
  return ref?.variant ?? '';
}

/** Full comparable ref: variant normalised to '' when absent so "no variant" matches. */
export function toComparableRef(ref: Pick<ModelRef, 'providerID' | 'id' | 'variant'>): ModelRef {
  const result: ModelRef = { id: ref.id, providerID: ref.providerID };
  const variant = normalizedVariant(ref);
  if (variant) result.variant = variant;
  return result;
}

export function sameModelRef(
  a: Pick<ModelRef, 'providerID' | 'id' | 'variant'> | null | undefined,
  b: Pick<ModelRef, 'providerID' | 'id' | 'variant'> | null | undefined,
): boolean {
  if (!a || !b) return false;
  return a.id === b.id && a.providerID === b.providerID && normalizedVariant(a) === normalizedVariant(b);
}

export function variantIds(model: ModelInfo | null | undefined): string[] {
  if (!model) return [];
  const raw: unknown = model.variants;
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const entry of raw) {
    const id =
      typeof entry === 'string'
        ? entry
        : entry && typeof entry === 'object' && typeof (entry as { id?: unknown }).id === 'string'
          ? ((entry as { id: string }).id as string)
          : '';
    if (!id || seen.has(id)) continue;
    seen.add(id);
    result.push(id);
  }
  return result;
}

const VARIANT_LABELS: Record<string, string> = {
  '': 'Default',
  default: 'Default',
  minimal: 'Minimal',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  xhigh: 'Extra high',
  max: 'Max',
};

export function variantLabel(id: string): string {
  const key = id.toLowerCase();
  const mapped = VARIANT_LABELS[key];
  if (mapped) return mapped;
  return humanizeId(id);
}

/** Free only when a cost table exists and every input/output price is exactly zero. */
export function isFreeModel(model: ModelInfo): boolean {
  const cost = model.cost;
  if (!Array.isArray(cost) || cost.length === 0) return false;
  return cost.every((entry) => entry && entry.input === 0 && entry.output === 0);
}

export function isVisibleModel(model: ModelInfo): boolean {
  return model.enabled !== false && model.status !== 'disabled';
}

export function modelMatchesQuery(model: ModelInfo, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  const haystacks = [model.name ?? '', model.id ?? '', model.modelID ?? '', model.providerID ?? ''];
  return haystacks.some((value) => value.toLowerCase().includes(needle));
}

export interface ModelGroup {
  providerID: string;
  models: ModelInfo[];
}

/** Group models by providerID preserving first-seen provider order. */
export function groupModels(models: ModelInfo[]): ModelGroup[] {
  const groups: ModelGroup[] = [];
  const byProvider = new Map<string, ModelGroup>();
  for (const model of models) {
    const providerID = model.providerID || 'Unknown';
    let group = byProvider.get(providerID);
    if (!group) {
      group = { providerID, models: [] };
      byProvider.set(providerID, group);
      groups.push(group);
    }
    group.models.push(model);
  }
  return groups;
}

/** Best-effort session token estimate: input + output + cache reads/writes. */
export function sessionTokenTotal(tokens: TokenUsage | undefined | null): number | null {
  if (!tokens) return null;
  const total =
    (tokens.input ?? 0) + (tokens.output ?? 0) + (tokens.cache?.read ?? 0) + (tokens.cache?.write ?? 0);
  return Number.isFinite(total) ? total : null;
}

export function modelTooLongForSession(model: ModelInfo, tokenTotal: number | null): boolean {
  const limit = model.limit?.context;
  if (typeof limit !== 'number' || !Number.isFinite(limit) || limit <= 0) return false;
  if (tokenTotal === null) return false;
  return tokenTotal > limit;
}

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isValidTimeString(value: string): boolean {
  return TIME_PATTERN.test(value);
}

export function timeToMinutes(value: string): number | null {
  if (!TIME_PATTERN.test(value)) return null;
  const [hours, minutes] = value.split(':').map((part) => Number.parseInt(part, 10));
  return hours * 60 + minutes;
}

/**
 * Quiet-hours window check. Overnight ranges wrap past midnight
 * (e.g. 22:00 -> 07:00 covers late evening and early morning).
 * Equal start/end is treated as "not configured" (no quiet window).
 */
export function isQuietAt(from: string, to: string, now: Date = new Date()): boolean {
  const start = timeToMinutes(from);
  const end = timeToMinutes(to);
  if (start === null || end === null || start === end) return false;
  const current = now.getHours() * 60 + now.getMinutes();
  if (start < end) return current >= start && current < end;
  return current >= start || current < end;
}

export function formatModelRefLabel(
  ref: ModelRef | null | undefined,
  models: ModelInfo[] | null | undefined,
): string {
  if (!ref) return 'Server default';
  const match = models?.find((model) => modelKeyOfInfo(model) === modelKeyOfRef(ref));
  const name = match?.name?.trim() ? match.name : ref.id;
  const variant = normalizedVariant(ref);
  return variant ? `${name} · ${variantLabel(variant)}` : name;
}

/** Lowercase kebab slug for theme/style testids. */
export function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
