import { forwardRef, type HTMLAttributes } from 'react';
import { cn } from '../utils/cn';
import styles from './ui.module.css';

export type CardVariant = 'default' | 'inset' | 'surface2' | 'attention';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant;
  attentionEdge?: boolean;
  tight?: boolean;
  flush?: boolean;
}

const VARIANT_CLASS: Record<CardVariant, string> = {
  default: '',
  inset: styles.cardInset,
  surface2: styles.cardSurface2,
  attention: styles.cardAttention,
};

export const Card = forwardRef<HTMLDivElement, CardProps>(function Card(
  { variant = 'default', attentionEdge = false, tight = false, flush = false, className, children, ...rest },
  ref,
) {
  return (
    <div
      ref={ref}
      className={cn(
        styles.card,
        VARIANT_CLASS[variant],
        attentionEdge && styles.cardAttentionEdge,
        tight && styles.cardTight,
        flush && styles.cardFlush,
        className,
      )}
      {...rest}
    >
      {children}
    </div>
  );
});
