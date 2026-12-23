import { useId, type ReactNode } from 'react';
import { cn } from '../utils/cn';
import styles from './ui.module.css';

export interface SwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
  id?: string;
  ariaLabel?: string;
  className?: string;
  'data-testid'?: string;
}

export function Switch({
  checked,
  onChange,
  label,
  description,
  disabled = false,
  id,
  ariaLabel,
  className,
  'data-testid': dataTestId,
}: SwitchProps) {
  const generatedId = useId();
  const switchId = id ?? `switch-${generatedId}`;
  const hasText = label !== undefined || description !== undefined;
  const control = (
    <button
      id={switchId}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={!hasText ? ariaLabel ?? 'Toggle' : ariaLabel}
      disabled={disabled}
      className={cn(styles.switch, className)}
      onClick={() => onChange(!checked)}
      data-testid={dataTestId}
    >
      <span className={styles.switchTrack} aria-hidden="true">
        <span className={styles.switchThumb} />
      </span>
    </button>
  );
  if (!hasText) return control;
  return (
    <div className={styles.switchRow}>
      <div className={styles.switchText}>
        {label !== undefined && (
          <label htmlFor={switchId} className={styles.switchLabel}>
            {label}
          </label>
        )}
        {description !== undefined && <span className={styles.switchDescription}>{description}</span>}
      </div>
      {control}
    </div>
  );
}
