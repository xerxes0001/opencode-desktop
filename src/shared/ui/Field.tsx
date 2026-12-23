import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from 'react';
import { cn } from '../utils/cn';
import { Icon, type IconName } from './Icon';
import styles from './ui.module.css';

export interface FieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  label?: ReactNode;
  helper?: ReactNode;
  error?: string | boolean;
  leadingIcon?: IconName;
  suffix?: ReactNode;
  mono?: boolean;
  counter?: ReactNode;
  hideLabel?: boolean;
  containerClassName?: string;
  inputClassName?: string;
}

export const Field = forwardRef<HTMLInputElement, FieldProps>(function Field(
  {
    label,
    helper,
    error,
    leadingIcon,
    suffix,
    mono = false,
    counter,
    hideLabel = false,
    containerClassName,
    inputClassName,
    id,
    className,
    disabled,
    'aria-describedby': ariaDescribedBy,
    ...rest
  },
  ref,
) {
  const generatedId = useId();
  const inputId = id ?? `field-${generatedId}`;
  const helperId = `${inputId}-helper`;
  const errorId = `${inputId}-error`;
  const errorText = typeof error === 'string' ? error : error ? 'Check this value.' : undefined;
  const describedBy = [ariaDescribedBy, errorText ? errorId : helper ? helperId : undefined]
    .filter(Boolean)
    .join(' ') || undefined;

  return (
    <div className={cn(styles.field, containerClassName)}>
      {label && (
        <label htmlFor={inputId} className={cn(styles.fieldLabel, hideLabel && 'sr-only')}>
          {label}
        </label>
      )}
      <div
        className={cn(
          styles.fieldShell,
          errorText && styles.fieldShellError,
          disabled && styles.fieldShellDisabled,
        )}
      >
        {leadingIcon && (
          <span className={styles.fieldLeading} aria-hidden="true">
            <Icon name={leadingIcon} size="inline" />
          </span>
        )}
        <input
          ref={ref}
          id={inputId}
          className={cn(styles.fieldInput, mono && styles.fieldInputMono, inputClassName)}
          disabled={disabled}
          aria-invalid={errorText ? true : undefined}
          aria-describedby={describedBy}
          {...rest}
        />
        {suffix && <span className={styles.fieldSuffix}>{suffix}</span>}
      </div>
      {(errorText || helper || counter) && (
        <div className={styles.fieldFooter}>
          {errorText ? (
            <span id={errorId} className={styles.fieldError} role="alert">
              {errorText}
            </span>
          ) : helper ? (
            <span id={helperId} className={styles.fieldHelper}>
              {helper}
            </span>
          ) : (
            <span />
          )}
          {counter !== undefined && <span className={styles.fieldCounter}>{counter}</span>}
        </div>
      )}
    </div>
  );
});
