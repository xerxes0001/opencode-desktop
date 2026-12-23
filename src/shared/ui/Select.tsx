import { forwardRef, useId, type ReactNode, type SelectHTMLAttributes } from 'react';
import { cn } from '../utils/cn';
import { Icon } from './Icon';
import styles from './ui.module.css';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: ReactNode;
  helper?: ReactNode;
  error?: string | boolean;
  options?: SelectOption[];
  hideLabel?: boolean;
  containerClassName?: string;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  {
    label,
    helper,
    error,
    options,
    hideLabel = false,
    containerClassName,
    children,
    id,
    disabled,
    'aria-describedby': ariaDescribedBy,
    ...rest
  },
  ref,
) {
  const generatedId = useId();
  const selectId = id ?? `select-${generatedId}`;
  const helperId = `${selectId}-helper`;
  const errorId = `${selectId}-error`;
  const errorText = typeof error === 'string' ? error : error ? 'Check this value.' : undefined;
  const describedBy = [ariaDescribedBy, errorText ? errorId : helper ? helperId : undefined]
    .filter(Boolean)
    .join(' ') || undefined;

  return (
    <div className={cn(styles.field, containerClassName)}>
      {label && (
        <label htmlFor={selectId} className={cn(styles.fieldLabel, hideLabel && 'sr-only')}>
          {label}
        </label>
      )}
      <div className={styles.selectShell}>
        <select
          ref={ref}
          id={selectId}
          className={styles.selectNative}
          disabled={disabled}
          aria-invalid={errorText ? true : undefined}
          aria-describedby={describedBy}
          {...rest}
        >
          {options
            ? options.map((option) => (
                <option key={option.value} value={option.value} disabled={option.disabled}>
                  {option.label}
                </option>
              ))
            : children}
        </select>
        <span className={styles.selectChevron} aria-hidden="true">
          <Icon name="chevronDown" size="inline" />
        </span>
      </div>
      {errorText ? (
        <span id={errorId} className={styles.fieldError} role="alert">
          {errorText}
        </span>
      ) : helper ? (
        <span id={helperId} className={styles.fieldHelper}>
          {helper}
        </span>
      ) : null}
    </div>
  );
});
