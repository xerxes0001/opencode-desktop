import type { CSSProperties } from 'react';
import { cn } from '../utils/cn';
import styles from './ui.module.css';

export interface SkeletonProps {
  /** Number of placeholder rows; defaults to one block. */
  rows?: number;
  height?: number | string;
  width?: number | string;
  className?: string;
  style?: CSSProperties;
  'data-testid'?: string;
}

export function Skeleton({
  rows = 1,
  height,
  width,
  className,
  style,
  'data-testid': dataTestId,
}: SkeletonProps) {
  const blockStyle: CSSProperties = {
    height: height ?? 'var(--size-skeleton-row)',
    width,
    ...style,
  };
  if (rows <= 1) {
    return (
      <div
        className={cn(styles.skeleton, className)}
        style={blockStyle}
        aria-hidden="true"
        data-testid={dataTestId}
      />
    );
  }
  return (
    <div className={cn(styles.skeletonList, className)} aria-hidden="true" data-testid={dataTestId}>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className={styles.skeleton} style={blockStyle} />
      ))}
    </div>
  );
}
