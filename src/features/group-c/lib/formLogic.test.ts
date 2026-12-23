import { describe, expect, it } from 'vitest';
import type { FormField } from '../../../shared/api/types';
import {
  buildAnswerPayload,
  hasAnswers,
  initialAnswers,
  isFieldActive,
  validateForm,
} from './formLogic';

const fields: FormField[] = [
  {
    key: 'environment',
    type: 'string',
    title: 'Environment',
    required: true,
    options: [
      { value: 'staging', label: 'Staging' },
      { value: 'production', label: 'Production' },
    ],
  },
  {
    key: 'notes',
    type: 'string',
    title: 'Notes',
    when: [{ key: 'environment', op: 'eq', value: 'production' }],
  },
  {
    key: 'regions',
    type: 'multiselect',
    title: 'Regions',
    options: [
      { value: 'eu', label: 'EU' },
      { value: 'us', label: 'US' },
    ],
    minItems: 1,
    when: [{ key: 'environment', op: 'eq', value: 'staging' }],
  },
  {
    key: 'replicas',
    type: 'integer',
    title: 'Replicas',
    minimum: 1,
    maximum: 5,
  },
  {
    key: 'confirm',
    type: 'boolean',
    title: 'Confirm',
    default: true,
  },
];

describe('formLogic', () => {
  it('seeds defaults and pre-fills booleans', () => {
    const answers = initialAnswers(fields);
    expect(answers.confirm).toBe(true);
    expect(answers.regions).toEqual([]);
    expect(answers.environment).toBe('');
  });

  it('requires ALL when conditions and treats unanswered references as inactive', () => {
    const answers = initialAnswers(fields);
    expect(isFieldActive(fields[1], answers)).toBe(false);
    answers.environment = 'staging';
    expect(isFieldActive(fields[1], answers)).toBe(false);
    answers.environment = 'production';
    expect(isFieldActive(fields[1], answers)).toBe(true);
  });

  it('supports eq as includes for multiselect and neq', () => {
    const field: FormField = {
      key: 'x',
      type: 'string',
      when: [
        { key: 'tags', op: 'eq', value: 'a' },
        { key: 'mode', op: 'neq', value: 'off' },
      ],
    };
    const answers = { tags: ['a', 'b'], mode: 'on' };
    expect(isFieldActive(field, answers)).toBe(true);
    expect(isFieldActive(field, { tags: ['b'], mode: 'on' })).toBe(false);
    expect(isFieldActive(field, { tags: ['a'], mode: 'off' })).toBe(false);
    expect(isFieldActive(field, { tags: ['a'] })).toBe(false);
  });

  it('validates required, numeric range and multiselect counts', () => {
    const answers = initialAnswers(fields);
    let errors = validateForm(fields, answers);
    expect(errors.environment).toBe('This field is required.');

    answers.environment = 'staging';
    answers.replicas = 9;
    answers.regions = [];
    errors = validateForm(fields, answers);
    expect(errors.replicas).toBe('Must be between 1 and 5.');
    expect(errors.regions).toBe('Pick at least 1.');
    expect(errors.notes).toBeUndefined();

    answers.replicas = 2;
    answers.environment = 'production';
    errors = validateForm(fields, answers);
    expect(errors.environment).toBeUndefined();
    expect(errors.replicas).toBeUndefined();
  });

  it('builds a payload with only active, defined answers', () => {
    const answers = initialAnswers(fields);
    answers.environment = 'staging';
    answers.replicas = 3;
    answers.notes = 'ignored while inactive';
    const payload = buildAnswerPayload(fields, answers);
    expect(payload.environment).toBe('staging');
    expect(payload.replicas).toBe(3);
    expect(payload.confirm).toBe(true);
    expect('notes' in payload).toBe(false);
    expect('regions' in payload).toBe(false);

    answers.environment = 'production';
    const activePayload = buildAnswerPayload(fields, answers);
    expect(activePayload.notes).toBe('ignored while inactive');
  });

  it('omits empty optional strings and empty optional multiselects', () => {
    const optional: FormField[] = [
      { key: 'a', type: 'string' },
      { key: 'b', type: 'multiselect', options: [{ value: 'x', label: 'X' }] },
    ];
    const answers = { a: '', b: [] };
    expect(buildAnswerPayload(optional, answers)).toEqual({});
  });

  it('detects dirty answers against defaults', () => {
    const answers = initialAnswers(fields);
    expect(hasAnswers(fields, answers)).toBe(false);
    answers.environment = 'production';
    expect(hasAnswers(fields, answers)).toBe(true);
  });
});
