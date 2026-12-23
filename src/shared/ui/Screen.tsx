import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '../utils/cn';
import styles from './ui.module.css';

export type ScreenWidth = 'reading' | 'home' | 'settings' | 'review' | 'full';

export interface ScreenProps extends Omit<HTMLAttributes<HTMLDivElement>, 'title'> {
  width?: ScreenWidth;
  /** false makes the screen a fixed viewport column whose inner area scrolls (conversation, review). */
  scroll?: boolean;
  innerClassName?: string;
  innerStyle?: React.CSSProperties;
  children: ReactNode;
}

const WIDTH_CLASS: Record<ScreenWidth, string> = {
  reading: styles.screenInnerReading,
  home: styles.screenInnerHome,
  settings: styles.screenInnerSettings,
  review: styles.screenInnerReview,
  full: styles.screenInnerFull,
};

export function Screen({
  width = 'reading',
  scroll = true,
  innerClassName,
  innerStyle,
  className,
  children,
  ...rest
}: ScreenProps) {
  return (
    <div className={cn(scroll ? styles.screen : styles.screenNoScroll, className)} {...rest}>
      <div
        className={cn(
          styles.screenInner,
          WIDTH_CLASS[width],
          !scroll && styles.screenInnerFill,
          innerClassName,
        )}
        style={innerStyle}
      >
        {children}
      </div>
    </div>
  );
}

export function ScreenInner({
  width = 'reading',
  fill = false,
  noPad = false,
  className,
  style,
  children,
}: {
  width?: ScreenWidth;
  fill?: boolean;
  noPad?: boolean;
  className?: string;
  style?: React.CSSProperties;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        styles.screenInner,
        WIDTH_CLASS[width],
        fill && styles.screenInnerFill,
        noPad && styles.screenInnerNoPad,
        className,
      )}
      style={style}
    >
      {children}
    </div>
  );
}
