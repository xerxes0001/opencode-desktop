import type { ReactNode } from 'react';
import { cn } from '../utils/cn';
import { Icon, type IconName } from './Icon';
import styles from './ui.module.css';

export type ChipTone = 'neutral' | 'accent' | 'attention' | 'success';

export interface ChipProps {
  children: ReactNode;
  icon?: IconName;
  tone?: ChipTone;
  selected?: boolean;
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
  title?: string;
  'data-testid'?: string;
}

const TONE_CLASS: Record<ChipTone, string> = {
  neutral: styles.chipNeutral,
  accent: styles.chipAccent,
  attention: styles.chipAttention,
  success: styles.chipSuccess,
};

export function Chip({
  children,
  icon,
  tone = 'neutral',
  selected = false,
  onClick,
  disabled = false,
  className,
  title,
  'data-testid': dataTestId,
}: ChipProps) {
  const classes = cn(styles.chip, TONE_CLASS[tone], selected && styles.chipSelected, className);
  const content = (
    <>
      {icon && (
        <span className={styles.chipIcon} aria-hidden="true">
          <Icon name={icon} size="inline" />
        </span>
      )}
      {children}
    </>
  );
  if (onClick) {
    return (
      <button
        type="button"
        className={classes}
        onClick={onClick}
        disabled={disabled}
        aria-pressed={selected || undefined}
        title={title}
        data-testid={dataTestId}
      >
        {content}
      </button>
    );
  }
  return (
    <span className={classes} title={title} data-testid={dataTestId}>
      {content}
    </span>
  );
}
