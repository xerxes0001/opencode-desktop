import type { ReactNode } from 'react';
import { cn } from '../utils/cn';
import styles from './ui.module.css';

export interface SectionLabelProps {
  children?: ReactNode;
  label?: ReactNode;
  trailing?: ReactNode;
  className?: string;
  id?: string;
}

export function SectionLabel({ children, label, trailing, className, id }: SectionLabelProps) {
  return (
    <div className={cn(styles.sectionLabel, className)} id={id}>
      <span className={styles.sectionLabelText}>{children ?? label}</span>
      {trailing !== undefined && <span className={styles.sectionLabelTrailing}>{trailing}</span>}
    </div>
  );
}
