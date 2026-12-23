import type { ActiveSessionStatus, SessionInfo } from '../../shared/api/types';
import { Icon, ListRow, Mark, Spinner } from '../../shared/ui';
import { formatDuration, formatRelativeTime } from '../../shared/utils/time';
import { sessionDisplayTitle } from '../../shared/utils/basename';
import styles from './group-a.module.css';
import { sessionProjectLabel } from './utils';

export interface SessionRowProps {
  session: SessionInfo;
  active?: ActiveSessionStatus | null;
  variant?: 'recent' | 'running';
  now?: number;
  testId?: string;
  showOutcome?: boolean;
  onOpen?: (session: SessionInfo) => void;
}

export function SessionRow({
  session,
  active,
  variant = 'recent',
  now,
  testId,
  showOutcome = false,
  onOpen,
}: SessionRowProps) {
  const running = Boolean(active && active.type !== 'idle');
  const title = sessionDisplayTitle(session.title);
  const project = sessionProjectLabel(session);
  const relative = formatRelativeTime(session.time.updated, now);
  const outcome = session.outcome;

  const parts: string[] = [];
  if (project) parts.push(project);
  if (variant === 'recent' && relative) parts.push(relative);
  if (showOutcome && !running && outcome && outcome !== 'succeeded') parts.push(outcome);
  const supporting = parts.join(' · ');

  let trailing: React.ReactNode;
  let statusText = '';
  if (running) {
    statusText = 'Working…';
    trailing = (
      <span className={styles.linkRow} aria-hidden="true">
        <Spinner size={16} />
        <span className={styles.secondaryText}>
          {formatDuration((now ?? Date.now()) - (session.time.updated ?? Date.now()))}
        </span>
      </span>
    );
  } else if (outcome === 'failed') {
    statusText = 'failed';
    trailing = (
      <span className={styles.attentionIcon} aria-hidden="true">
        <Icon name="warning" size="sm" />
      </span>
    );
  } else if (outcome === 'interrupted') {
    statusText = 'Stopped';
    trailing = (
      <span className={styles.mutedIcon} aria-hidden="true">
        <Icon name="stop" size="sm" />
      </span>
    );
  }

  const ariaLabel = [title, supporting, statusText].filter(Boolean).join('. ');

  return (
    <ListRow
      leading={<Mark icon="bot" tone="accent" />}
      title={<span className={styles.truncate}>{title}</span>}
      supporting={supporting || undefined}
      trailing={trailing}
      twoLine
      onClick={onOpen ? () => onOpen(session) : undefined}
      aria-label={ariaLabel}
      data-testid={testId}
      data-session-row={session.id}
    />
  );
}
