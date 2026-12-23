import type {
  FormAnswer,
  FormAnswerValue,
  FormField,
  FormWhen,
} from '../../../shared/api/types';

export type FormAnswers = Record<string, FormAnswerValue | undefined>;
export type FormErrors = Record<string, string>;

export function humanizeFieldKey(key: string): string {
  const text = key
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .trim();
  if (!text) return key;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function fieldLabel(field: FormField): string {
  return field.title?.trim() || humanizeFieldKey(field.key);
}

function isEmptyValue(value: FormAnswerValue | undefined): boolean {
  if (value === undefined) return true;
  if (typeof value === 'string') return value.trim() === '';
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === 'number') return Number.isNaN(value);
  return false;
}

function matchesCondition(
  condition: FormWhen,
  answers: FormAnswers,
): boolean {
  const current = answers[condition.key];
  if (current === undefined) return false;
  let equal: boolean;
  if (Array.isArray(current)) {
    equal = current.some((item) => String(item) === String(condition.value));
  } else if (typeof current === 'boolean' || typeof condition.value === 'boolean') {
    equal = Boolean(current) === Boolean(condition.value);
  } else if (typeof current === 'number' || typeof condition.value === 'number') {
    equal = Number(current) === Number(condition.value);
  } else {
    equal = String(current) === String(condition.value);
  }
  return condition.op === 'neq' ? !equal : equal;
}

/** `when` conditions must ALL hold; an unanswered reference makes the field inactive. */
export function isFieldActive(field: FormField, answers: FormAnswers): boolean {
  if (!field.when?.length) return true;
  return field.when.every((condition) => matchesCondition(condition, answers));
}

export function initialAnswers(fields: FormField[]): FormAnswers {
  const answers: FormAnswers = {};
  for (const field of fields) {
    if (field.type === 'external') continue;
    if (field.type === 'boolean') {
      answers[field.key] = field.default ?? false;
    } else if (field.type === 'multiselect') {
      answers[field.key] = field.default ? [...field.default] : [];
    } else if (field.type === 'number' || field.type === 'integer') {
      answers[field.key] = field.default;
    } else if (field.type === 'string') {
      answers[field.key] = field.default ?? '';
    }
  }
  return answers;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const URI_RE = /^(https?:\/\/|mailto:)\S+$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DATE_TIME_RE = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/;

function validateField(field: FormField, value: FormAnswerValue | undefined): string | null {
  if (field.required && isEmptyValue(value)) return 'This field is required.';
  if (field.type === 'multiselect') {
    const items = Array.isArray(value) ? value : [];
    if (field.minItems !== undefined && items.length < field.minItems) {
      return `Pick at least ${field.minItems}.`;
    }
    if (field.maxItems !== undefined && items.length > field.maxItems) {
      return `Pick at most ${field.maxItems}.`;
    }
    return null;
  }
  if (isEmptyValue(value)) return null;

  switch (field.type) {
    case 'string': {
      const text = String(value);
      if (field.minLength !== undefined && text.length < field.minLength) {
        return `Use at least ${field.minLength} characters.`;
      }
      if (field.maxLength !== undefined && text.length > field.maxLength) {
        return `Use at most ${field.maxLength} characters.`;
      }
      if (field.pattern) {
        try {
          if (!new RegExp(field.pattern).test(text)) return 'This value has the wrong format.';
        } catch {
          // An invalid server pattern must not block the user.
        }
      }
      if (field.format === 'email' && !EMAIL_RE.test(text)) return 'Enter a valid email address.';
      if (field.format === 'uri' && !URI_RE.test(text)) return 'Enter a valid link.';
      if (field.format === 'date' && !DATE_RE.test(text)) return 'Enter a date.';
      if (field.format === 'date-time' && !DATE_TIME_RE.test(text)) return 'Enter a date and time.';
      return null;
    }
    case 'number':
    case 'integer': {
      const numeric = Number(value);
      if (Number.isNaN(numeric)) return 'Enter a number.';
      if (field.type === 'integer' && !Number.isInteger(numeric)) return 'Enter a whole number.';
      const min = field.minimum;
      const max = field.maximum;
      if (min !== undefined && max !== undefined && (numeric < min || numeric > max)) {
        return `Must be between ${min} and ${max}.`;
      }
      if (min !== undefined && numeric < min) return `Must be at least ${min}.`;
      if (max !== undefined && numeric > max) return `Must be at most ${max}.`;
      return null;
    }
    default:
      return null;
  }
}

export function validateForm(fields: FormField[], answers: FormAnswers): FormErrors {
  const errors: FormErrors = {};
  for (const field of fields) {
    if (field.hidden || field.type === 'external') continue;
    if (!isFieldActive(field, answers)) continue;
    const error = validateField(field, answers[field.key]);
    if (error) errors[field.key] = error;
  }
  return errors;
}

/** Only active, defined answers; inactive/external fields are excluded. */
export function buildAnswerPayload(fields: FormField[], answers: FormAnswers): FormAnswer {
  const payload: FormAnswer = {};
  for (const field of fields) {
    if (field.hidden || field.type === 'external') continue;
    if (!isFieldActive(field, answers)) continue;
    const value = answers[field.key];
    if (value === undefined) continue;
    if (typeof value === 'string') {
      if (value === '') continue;
      payload[field.key] = value;
    } else if (Array.isArray(value)) {
      if (value.length === 0 && !field.required) continue;
      payload[field.key] = value;
    } else if (typeof value === 'number') {
      if (Number.isNaN(value)) continue;
      payload[field.key] = value;
    } else {
      payload[field.key] = value;
    }
  }
  return payload;
}

export function hasAnswers(fields: FormField[], answers: FormAnswers): boolean {
  const defaults = initialAnswers(fields);
  return Object.keys(answers).some((key) => {
    const value = answers[key];
    const fallback = defaults[key];
    if (Array.isArray(value) || Array.isArray(fallback)) {
      return JSON.stringify(value ?? []) !== JSON.stringify(fallback ?? []);
    }
    return value !== fallback;
  });
}

export function multiselectHint(field: FormField): string | null {
  if (field.type !== 'multiselect') return null;
  const { minItems, maxItems } = field;
  if (minItems !== undefined && maxItems !== undefined) return `Pick ${minItems}–${maxItems}`;
  if (minItems !== undefined) return `Pick at least ${minItems}`;
  if (maxItems !== undefined) return `Pick up to ${maxItems}`;
  return null;
}
