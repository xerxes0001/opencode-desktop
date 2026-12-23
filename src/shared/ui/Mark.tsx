import type { ReactNode } from 'react';
import { cn } from '../utils/cn';
import { Icon, type IconName } from './Icon';
import styles from './ui.module.css';

export type MarkTone = 'accent' | 'partner' | 'attention' | 'neutral' | 'success';
export type MarkSize = 'md' | 'sm' | 'xs';

export interface MarkProps {
  icon?: IconName;
  children?: ReactNode;
  tone?: MarkTone;
  size?: MarkSize;
  label?: string;
  className?: string;
}

const TONE_CLASS: Record<MarkTone, string> = {
  accent: '',
  partner: styles.markPartner,
  attention: styles.markAttention,
  neutral: styles.markNeutral,
  success: styles.markSuccess,
};

export function Mark({ icon, children, tone = 'accent', size = 'md', label, className }: MarkProps) {
  const iconSize = size === 'md' ? 'mark' : size === 'sm' ? 'sm' : 'inline';
  return (
    <span
      className={cn(
        styles.mark,
        size === 'sm' && styles.markSm,
        size === 'xs' && styles.markXs,
        TONE_CLASS[tone],
        className,
      )}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {icon ? <Icon name={icon} size={iconSize} /> : children}
    </span>
  );
}
