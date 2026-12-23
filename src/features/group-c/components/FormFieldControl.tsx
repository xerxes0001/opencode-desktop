import { useEffect, useState, type ChangeEvent, type ReactNode } from 'react';
import type { FormAnswerValue, FormField } from '../../../shared/api/types';
import { toast } from '../../../shared/state/toast';
import { Chip, Field, Icon, Select, Switch, TextArea } from '../../../shared/ui';
import { fieldLabel, multiselectHint } from '../lib/formLogic';
import styles from '../styles/approvals.module.css';

export interface FormFieldControlProps {
  field: FormField;
  value: FormAnswerValue | undefined;
  error?: string;
  disabled?: boolean;
  customOpen: boolean;
  onCustomOpen: (open: boolean) => void;
  customOptions: string[];
  onAddCustomOption: (option: string) => void;
  onChange: (value: FormAnswerValue | undefined) => void;
}

function openExternal(url: string): void {
  if (!/^https?:\/\//i.test(url)) {
    toast({ message: 'This link can’t be opened.', tone: 'attention' });
    return;
  }
  const opened = window.open(url, '_blank', 'noopener,noreferrer');
  if (!opened) toast({ message: 'The browser blocked this link.', tone: 'attention' });
}

export function FormFieldControl({
  field,
  value,
  error,
  disabled = false,
  customOpen,
  onCustomOpen,
  customOptions,
  onAddCustomOption,
  onChange,
}: FormFieldControlProps) {
  const label = fieldLabel(field);
  const controlId = `form-input-${field.key}`;
  const requiredMark = field.required ? <span className={styles.requiredMark}>*</span> : null;
  const [numberText, setNumberText] = useState(value === undefined ? '' : String(value));
  const [customText, setCustomText] = useState('');
  const [newOption, setNewOption] = useState('');

  useEffect(() => {
    if (field.type !== 'number' && field.type !== 'integer') return;
    if (value === undefined) return;
    setNumberText((current) => (Number(current) === value ? current : String(value)));
  }, [field.type, value]);

  if (field.type === 'boolean') {
    return (
      <div className={styles.booleanCard}>
        <div className={styles.booleanText}>
          <span className={styles.fieldLabel}>
            {label}
            {requiredMark}
          </span>
          {field.description && <span className={styles.fieldDescription}>{field.description}</span>}
          {error && (
            <span className={styles.fieldError} role="alert">
              {error}
            </span>
          )}
        </div>
        <Switch
          checked={Boolean(value)}
          onChange={(next) => onChange(next)}
          ariaLabel={label}
          disabled={disabled}
        />
      </div>
    );
  }

  if (field.type === 'external') {
    return (
      <button
        type="button"
        className={styles.externalCard}
        onClick={() => openExternal(field.url)}
        disabled={disabled}
      >
        <span className={styles.externalText}>
          <span className={styles.fieldLabel}>{label}</span>
          {field.description && <span className={styles.fieldDescription}>{field.description}</span>}
          <span className={styles.externalCaption}>Opens in your browser</span>
        </span>
        <Icon name="externalLink" size="sm" />
      </button>
    );
  }

  let control: ReactNode = null;

  if (field.type === 'string') {
    if (field.options?.length) {
      const options = field.options;
      const selected = typeof value === 'string' ? value : '';
      const isKnownOption = options.some((option) => option.value === selected);
      const selectedOption = options.find((option) => option.value === selected);
      if (options.length <= 4) {
        control = (
          <div
            className={styles.radioGroup}
            role="radiogroup"
            aria-label={label}
            id={controlId}
          >
            {options.map((option) => {
              const checked = !customOpen && selected === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  className={styles.radioRow}
                  disabled={disabled}
                  onClick={() => {
                    onCustomOpen(false);
                    onChange(option.value);
                  }}
                >
                  <span className={checked ? styles.radioDotOn : styles.radioDot} aria-hidden="true" />
                  <span className={styles.radioText}>
                    <span className={styles.radioLabel}>{option.label}</span>
                    {option.description && (
                      <span className={styles.radioDescription}>{option.description}</span>
                    )}
                  </span>
                </button>
              );
            })}
            {field.custom && (
              <button
                type="button"
                role="radio"
                aria-checked={customOpen}
                className={styles.radioRow}
                disabled={disabled}
                onClick={() => {
                  onCustomOpen(true);
                  if (isKnownOption) onChange('');
                }}
              >
                <span className={customOpen ? styles.radioDotOn : styles.radioDot} aria-hidden="true" />
                <span className={styles.radioText}>
                  <span className={styles.radioLabel}>Other…</span>
                </span>
              </button>
            )}
          </div>
        );
      } else {
        control = (
          <div className={styles.selectBlock}>
            <Select
              id={controlId}
              aria-label={label}
              value={customOpen ? '__other__' : selected}
              disabled={disabled}
              onChange={(event) => {
                const next = event.target.value;
                if (next === '__other__') {
                  onCustomOpen(true);
                  if (isKnownOption) onChange('');
                } else {
                  onCustomOpen(false);
                  onChange(next);
                }
              }}
            >
              <option value="">Choose an option</option>
              {options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
              {field.custom && <option value="__other__">Other…</option>}
            </Select>
            {selectedOption?.description && !customOpen && (
              <span className={styles.fieldDescription}>{selectedOption.description}</span>
            )}
          </div>
        );
      }
    } else {
      const textValue = typeof value === 'string' ? value : '';
      const handleText = (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
        onChange(event.target.value);
      const multiline = field.maxLength === undefined || field.maxLength > 120;
      if (multiline) {
        control = (
          <TextArea
            id={controlId}
            aria-label={label}
            placeholder={field.placeholder}
            disabled={disabled}
            maxLength={field.maxLength}
            value={textValue}
            onChange={handleText}
            rows={3}
            showCounter={field.maxLength !== undefined}
          />
        );
      } else {
        const type =
          field.format === 'email'
            ? 'email'
            : field.format === 'uri'
              ? 'url'
              : field.format === 'date'
                ? 'date'
                : field.format === 'date-time'
                  ? 'datetime-local'
                  : 'text';
        control = (
          <Field
            id={controlId}
            aria-label={label}
            placeholder={field.placeholder}
            disabled={disabled}
            maxLength={field.maxLength}
            value={textValue}
            onChange={handleText}
            type={type}
            counter={
              field.maxLength !== undefined ? `${textValue.length}/${field.maxLength}` : undefined
            }
          />
        );
      }
    }
  } else if (field.type === 'number' || field.type === 'integer') {
    control = (
      <Field
        id={controlId}
        aria-label={label}
        inputMode={field.type === 'integer' ? 'numeric' : 'decimal'}
        value={numberText}
        disabled={disabled}
        placeholder={field.type === 'integer' ? 'Whole number' : 'Number'}
        onChange={(event) => {
          const raw = event.target.value;
          if (field.type === 'integer' && !/^-?\d*$/.test(raw)) return;
          if (field.type === 'number' && raw !== '' && !/^-?\d*\.?\d*$/.test(raw)) return;
          setNumberText(raw);
          if (raw === '' || raw === '-' || raw === '.' || raw === '-.') {
            onChange(undefined);
            return;
          }
          const parsed = Number(raw);
          if (!Number.isNaN(parsed)) onChange(parsed);
        }}
      />
    );
  } else if (field.type === 'multiselect') {
    const selected = Array.isArray(value) ? value : [];
    const hint = multiselectHint(field);
    const toggle = (option: string) => {
      const next = selected.includes(option)
        ? selected.filter((item) => item !== option)
        : [...selected, option];
      onChange(next);
    };
    const allOptions = [...field.options.map((option) => option.value), ...customOptions];
    control = (
      <div className={styles.multiselectBlock}>
        {allOptions.length <= 8 ? (
          <div className={styles.chipWrap} id={controlId} role="group" aria-label={label}>
            {field.options.map((option) => (
              <Chip
                key={option.value}
                selected={selected.includes(option.value)}
                onClick={() => toggle(option.value)}
                disabled={disabled}
                title={option.description}
              >
                {option.label}
              </Chip>
            ))}
            {customOptions.map((option) => (
              <Chip
                key={`custom-${option}`}
                selected={selected.includes(option)}
                onClick={() => toggle(option)}
                disabled={disabled}
              >
                {option}
              </Chip>
            ))}
          </div>
        ) : (
          <div className={styles.checklist} id={controlId} role="group" aria-label={label}>
            {field.options.map((option) => {
              const checked = selected.includes(option.value);
              return (
                <button
                  key={option.value}
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  className={styles.checkRow}
                  disabled={disabled}
                  onClick={() => toggle(option.value)}
                >
                  <span className={checked ? styles.checkBoxOn : styles.checkBox} aria-hidden="true">
                    {checked && <Icon name="check" size="inline" />}
                  </span>
                  <span className={styles.radioText}>
                    <span className={styles.radioLabel}>{option.label}</span>
                    {option.description && (
                      <span className={styles.radioDescription}>{option.description}</span>
                    )}
                  </span>
                </button>
              );
            })}
            {customOptions.map((option) => {
              const checked = selected.includes(option);
              return (
                <button
                  key={`custom-${option}`}
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  className={styles.checkRow}
                  disabled={disabled}
                  onClick={() => toggle(option)}
                >
                  <span className={checked ? styles.checkBoxOn : styles.checkBox} aria-hidden="true">
                    {checked && <Icon name="check" size="inline" />}
                  </span>
                  <span className={styles.radioText}>
                    <span className={styles.radioLabel}>{option}</span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
        {hint && <span className={styles.fieldDescription}>{hint}</span>}
        {field.custom && (
          <div className={styles.customOptionRow}>
            <Field
              aria-label="Add your own option"
              placeholder="Add your own"
              value={newOption}
              disabled={disabled}
              onChange={(event) => setNewOption(event.target.value)}
            />
            <button
              type="button"
              className={styles.addOptionButton}
              disabled={disabled || !newOption.trim()}
              onClick={() => {
                const option = newOption.trim();
                if (!option) return;
                onAddCustomOption(option);
                if (!selected.includes(option)) onChange([...selected, option]);
                setNewOption('');
              }}
            >
              Add
            </button>
          </div>
        )}
      </div>
    );
  }

  const showCustomField =
    field.type === 'string' && field.custom && customOpen;

  return (
    <div className={styles.field}>
      <label className={styles.fieldLabel} htmlFor={controlId}>
        {label}
        {requiredMark}
      </label>
      {control}
      {showCustomField && (
        <div className={styles.reveal}>
          <Field
            aria-label={`${label} (other)`}
            placeholder="Type your answer"
            value={customText}
            disabled={disabled}
            onChange={(event) => {
              setCustomText(event.target.value);
              onChange(event.target.value);
            }}
          />
        </div>
      )}
      {field.description && <span className={styles.fieldDescription}>{field.description}</span>}
      {error && (
        <span className={styles.fieldError} role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
