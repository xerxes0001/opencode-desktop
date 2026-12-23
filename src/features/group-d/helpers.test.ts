import { describe, expect, it } from 'vitest';
import type { AgentInfo, ModelInfo } from '../../shared/api/types';
import {
  agentDisplayName,
  formatModelRefLabel,
  groupModels,
  isFreeModel,
  isQuietAt,
  isValidTimeString,
  modelMatchesQuery,
  modelTooLongForSession,
  sameModelRef,
  sessionTokenTotal,
  variantIds,
  variantLabel,
  visibleAgents,
} from './helpers';

function model(partial: Partial<ModelInfo>): ModelInfo {
  return {
    id: 'm1',
    modelID: 'm1',
    providerID: 'opencode',
    name: 'Model One',
    variants: [],
    ...partial,
  } as ModelInfo;
}

describe('agent helpers', () => {
  it('maps known agent ids to display names', () => {
    expect(agentDisplayName('build')).toBe('Build');
    expect(agentDisplayName('plan')).toBe('Plan');
    expect(agentDisplayName('general')).toBe('General');
    expect(agentDisplayName('explore')).toBe('Explore');
    expect(agentDisplayName('custom-agent', 'Custom')).toBe('Custom');
    expect(agentDisplayName('custom-agent')).toBe('Custom agent');
  });

  it('filters hidden and internal agents and dedupes', () => {
    const agents = [
      { id: 'build' },
      { id: 'compaction' },
      { id: 'title' },
      { id: 'summary' },
      { id: 'hidden-one', hidden: true },
      { id: 'build' },
      { id: 'plan' },
    ] as AgentInfo[];
    expect(visibleAgents(agents).map((agent) => agent.id)).toEqual(['build', 'plan']);
  });
});

describe('variant helpers', () => {
  it('extracts variant ids from objects and strings', () => {
    expect(variantIds(model({ variants: [{ id: 'low' }, 'max', { id: 'low' }] }))).toEqual(['low', 'max']);
    expect(variantIds(model({ variants: [] }))).toEqual([]);
    expect(variantIds(null)).toEqual([]);
  });

  it('maps variant labels with a Default fallback', () => {
    expect(variantLabel('')).toBe('Default');
    expect(variantLabel('minimal')).toBe('Minimal');
    expect(variantLabel('xhigh')).toBe('Extra high');
    expect(variantLabel('max')).toBe('Max');
    expect(variantLabel('turbo-mode')).toBe('Turbo mode');
  });

  it('compares refs with normalised variants', () => {
    expect(sameModelRef({ id: 'a', providerID: 'p' }, { id: 'a', providerID: 'p', variant: '' })).toBe(true);
    expect(sameModelRef({ id: 'a', providerID: 'p', variant: 'low' }, { id: 'a', providerID: 'p' })).toBe(false);
    expect(sameModelRef(null, { id: 'a', providerID: 'p' })).toBe(false);
  });
});

describe('model helpers', () => {
  it('only labels free when cost exists and all input/output are zero', () => {
    expect(isFreeModel(model({ cost: [{ input: 0, output: 0 }] }))).toBe(true);
    expect(isFreeModel(model({ cost: [{ input: 0, output: 0 }, { input: 0, output: 3 }] }))).toBe(false);
    expect(isFreeModel(model({ cost: [] }))).toBe(false);
    expect(isFreeModel(model({}))).toBe(false);
  });

  it('groups by provider preserving order', () => {
    const groups = groupModels([
      model({ id: 'a', providerID: 'p1' }),
      model({ id: 'b', providerID: 'p2' }),
      model({ id: 'c', providerID: 'p1' }),
    ]);
    expect(groups.map((group) => group.providerID)).toEqual(['p1', 'p2']);
    expect(groups[0].models.map((entry) => entry.id)).toEqual(['a', 'c']);
  });

  it('matches search across name, id and provider', () => {
    const entry = model({ id: 'deepseek-x', providerID: 'opencode', name: 'DeepSeek X' });
    expect(modelMatchesQuery(entry, 'deepseek')).toBe(true);
    expect(modelMatchesQuery(entry, 'OPENCODE')).toBe(true);
    expect(modelMatchesQuery(entry, 'nope')).toBe(false);
    expect(modelMatchesQuery(entry, '')).toBe(true);
  });

  it('formats stored refs with resolved names and variants', () => {
    const models = [model({ id: 'm1', providerID: 'opencode', name: 'Model One' })];
    expect(formatModelRefLabel({ id: 'm1', providerID: 'opencode' }, models)).toBe('Model One');
    expect(formatModelRefLabel({ id: 'm1', providerID: 'opencode', variant: 'high' }, models)).toBe(
      'Model One · High',
    );
    expect(formatModelRefLabel({ id: 'gone', providerID: 'acme' }, models)).toBe('gone');
    expect(formatModelRefLabel(null, models)).toBe('Server default');
  });
});

describe('context limit guard', () => {
  it('sums input, output and cache tokens', () => {
    expect(
      sessionTokenTotal({ input: 10, output: 5, reasoning: 99, cache: { read: 3, write: 2 } }),
    ).toBe(20);
    expect(sessionTokenTotal(undefined)).toBeNull();
  });

  it('blocks only when a context limit exists and the estimate exceeds it', () => {
    const limited = model({ limit: { context: 100, output: 10 } });
    expect(modelTooLongForSession(limited, 101)).toBe(true);
    expect(modelTooLongForSession(limited, 100)).toBe(false);
    expect(modelTooLongForSession(limited, null)).toBe(false);
    expect(modelTooLongForSession(model({}), 999999)).toBe(false);
  });
});

describe('quiet hours helpers', () => {
  it('validates HH:MM strictly', () => {
    expect(isValidTimeString('22:00')).toBe(true);
    expect(isValidTimeString('07:05')).toBe(true);
    expect(isValidTimeString('24:00')).toBe(false);
    expect(isValidTimeString('9:00')).toBe(false);
    expect(isValidTimeString('')).toBe(false);
  });

  it('handles same-day and overnight windows', () => {
    const at = (hour: number, minute = 0) => new Date(2026, 0, 1, hour, minute);
    expect(isQuietAt('09:00', '17:00', at(10))).toBe(true);
    expect(isQuietAt('09:00', '17:00', at(18))).toBe(false);
    expect(isQuietAt('22:00', '07:00', at(23))).toBe(true);
    expect(isQuietAt('22:00', '07:00', at(3))).toBe(true);
    expect(isQuietAt('22:00', '07:00', at(12))).toBe(false);
    expect(isQuietAt('07:00', '07:00', at(7))).toBe(false);
    expect(isQuietAt('bad', '07:00', at(3))).toBe(false);
  });
});
