import type { KeyboardEvent } from 'react';
import { cn } from '../utils/cn';
import { Icon, type IconName } from './Icon';
import styles from './ui.module.css';

export interface SegmentedOption {
  value: string;
  label: string;
  icon?: IconName;
  disabled?: boolean;
}

export interface SegmentedProps {
  value: string;
  options: SegmentedOption[];
  onChange: (value: string) => void;
  ariaLabel?: string;
  fullWidth?: boolean;
  disabled?: boolean;
  className?: string;
  'data-testid'?: string;
}

export function Segmented({
  value,
  options,
  onChange,
  ariaLabel,
  fullWidth = false,
  disabled = false,
  className,
  'data-testid': dataTestId,
}: SegmentedProps) {
  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    const enabled = options
      .map((option, idx) => ({ option, idx }))
      .filter(({ option }) => !option.disabled && !disabled);
    if (!enabled.length) return;
    const currentPos = enabled.findIndex(({ idx }) => idx === index);
    const delta = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1;
    const nextPos = (currentPos + delta + enabled.length) % enabled.length;
    const next = enabled[nextPos];
    onChange(next.option.value);
    const parent = event.currentTarget.parentElement;
    const buttons = parent?.querySelectorAll<HTMLButtonElement>('button[role="radio"]');
    buttons?.[next.idx]?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={cn(styles.segmented, fullWidth && styles.segmentedFull, className)}
      data-testid={dataTestId}
    >
      {options.map((option, index) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            disabled={disabled || option.disabled}
            className={styles.segmentedOption}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => handleKeyDown(event, index)}
          >
            {option.icon && <Icon name={option.icon} size="inline" />}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
