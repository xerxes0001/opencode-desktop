import { forwardRef, useId, type ReactNode, type TextareaHTMLAttributes } from 'react';
import { cn } from '../utils/cn';
import styles from './ui.module.css';

export interface TextAreaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: ReactNode;
  helper?: ReactNode;
  error?: string | boolean;
  mono?: boolean;
  hideLabel?: boolean;
  counter?: ReactNode;
  showCounter?: boolean;
  containerClassName?: string;
  textareaClassName?: string;
}

export const TextArea = forwardRef<HTMLTextAreaElement, TextAreaProps>(function TextArea(
  {
    label,
    helper,
    error,
    mono = false,
    hideLabel = false,
    counter,
    showCounter = false,
    containerClassName,
    textareaClassName,
    id,
    className,
    disabled,
    maxLength,
    value,
    'aria-describedby': ariaDescribedBy,
    ...rest
  },
  ref,
) {
  const generatedId = useId();
  const inputId = id ?? `textarea-${generatedId}`;
  const helperId = `${inputId}-helper`;
  const errorId = `${inputId}-error`;
  const errorText = typeof error === 'string' ? error : error ? 'Check this value.' : undefined;
  const describedBy = [ariaDescribedBy, errorText ? errorId : helper ? helperId : undefined]
    .filter(Boolean)
    .join(' ') || undefined;
  const length = typeof value === 'string' ? value.length : undefined;
  const displayCounter =
    counter !== undefined
      ? counter
      : showCounter && maxLength !== undefined && length !== undefined
        ? `${length}/${maxLength}`
        : undefined;

  return (
    <div className={cn(styles.field, containerClassName)}>
      {label && (
        <label htmlFor={inputId} className={cn(styles.fieldLabel, hideLabel && 'sr-only')}>
          {label}
        </label>
      )}
      <div
        className={cn(
          styles.textareaShell,
          errorText && styles.textareaShellError,
          disabled && styles.fieldShellDisabled,
        )}
      >
        <textarea
          ref={ref}
          id={inputId}
          className={cn(styles.textarea, mono && styles.textareaMono, textareaClassName)}
          disabled={disabled}
          maxLength={maxLength}
          value={value}
          aria-invalid={errorText ? true : undefined}
          aria-describedby={describedBy}
          {...rest}
        />
        {(helper || errorText || displayCounter !== undefined) && (
          <div className={styles.textareaFooter}>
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
            {displayCounter !== undefined && (
              <span className={styles.fieldCounter}>{displayCounter}</span>
            )}
          </div>
        )}
      </div>
    </div>
  );
});
