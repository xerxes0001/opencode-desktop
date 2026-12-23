import { useEffect, useRef, useState } from 'react';
import { cn } from '../utils/cn';
import { toast } from '../state/toast';
import { Icon } from './Icon';
import styles from './ui.module.css';

export interface CopyButtonProps {
  text: string;
  /** Visible label before copying. Spec: after copying it reads "Copied" for 2s. */
  label?: string;
  /** Accessible label when iconOnly is true. */
  ariaLabel?: string;
  iconOnly?: boolean;
  toastMessage?: string;
  className?: string;
  disabled?: boolean;
  'data-testid'?: string;
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the legacy fallback below.
  }
  try {
    if (typeof document === 'undefined') return false;
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    textarea.style.top = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function CopyButton({
  text,
  label = 'Copy',
  ariaLabel,
  iconOnly = false,
  toastMessage = 'Copied',
  className,
  disabled = false,
  'data-testid': dataTestId,
}: CopyButtonProps) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  const handleCopy = async () => {
    const ok = await copyText(text);
    if (!ok) {
      toast({ message: "Couldn't copy to the clipboard.", tone: 'attention' });
      return;
    }
    setCopied(true);
    toast({ message: toastMessage, tone: 'success', durationMs: 2000 });
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setCopied(false);
      timerRef.current = null;
    }, 2000);
  };

  const accessibleLabel = copied ? 'Copied' : ariaLabel ?? (iconOnly ? label : undefined);
  const icon = copied ? 'check' : 'copy';

  if (iconOnly) {
    return (
      <button
        type="button"
        className={cn(styles.iconButton, className)}
        onClick={() => void handleCopy()}
        disabled={disabled}
        aria-label={accessibleLabel ?? 'Copy'}
        title={accessibleLabel}
        data-testid={dataTestId}
      >
        <Icon name={icon} size="sm" />
      </button>
    );
  }

  return (
    <button
      type="button"
      className={cn(styles.textAction, className)}
      onClick={() => void handleCopy()}
      disabled={disabled}
      aria-live="polite"
      data-testid={dataTestId}
    >
      <Icon name={icon} size="inline" />
      {copied ? 'Copied' : label}
    </button>
  );
}
