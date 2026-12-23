import { useState } from 'react';
import type {
  CompactionTranscriptItem,
  IdleTranscriptItem,
  MarkerTranscriptItem,
  NoticeTranscriptItem,
} from '../state/projection';
import { Icon, type IconName, Spinner } from '../../../shared/ui';
import { cn } from '../../../shared/utils/cn';
import { Markdown } from './Markdown';
import styles from './conversation.module.css';

function prettyRaw(raw: unknown): string {
  try {
    return JSON.stringify(raw, null, 2) ?? '{}';
  } catch {
    return String(raw);
  }
}

function noticePresentation(item: NoticeTranscriptItem): {
  icon: IconName;
  label: string;
} {
  switch (item.noticeType) {
    case 'synthetic':
      return { icon: 'sparkles', label: item.description?.trim() || 'Context added' };
    case 'system':
      return { icon: 'sliders', label: item.description?.trim() || 'System update' };
    case 'skill':
      return { icon: 'bolt', label: `Skill · ${item.name || item.skill || 'skill'}` };
    default:
      return { icon: 'info', label: 'Server message' };
  }
}

export function TranscriptNotice({ item }: { item: NoticeTranscriptItem }) {
  const [expanded, setExpanded] = useState(false);
  const { icon, label } = noticePresentation(item);
  const body =
    item.noticeType === 'unknown'
      ? prettyRaw(item.raw)
      : item.text || item.description || '';
  const skillName = item.noticeType === 'skill' ? item.name || item.skill : undefined;

  return (
    <div
      className={styles.transcriptNotice}
      data-testid={`transcript-notice-${item.id}`}
      data-notice-type={item.noticeType}
    >
      <button
        type="button"
        className={styles.transcriptNoticeHeader}
        onClick={() => setExpanded((value) => !value)}
        aria-expanded={expanded}
      >
        <span className={styles.transcriptNoticeIcon} aria-hidden="true">
          <Icon name={icon} size="inline" />
        </span>
        <span className={styles.transcriptNoticeTitle}>{label}</span>
        {skillName && <span className={styles.monoChip}>{skillName}</span>}
        <span className={styles.transcriptNoticeChevron} aria-hidden="true">
          <Icon name={expanded ? 'chevronUp' : 'chevronDown'} size={16} />
        </span>
      </button>
      {!expanded && body && (
        <div className={styles.transcriptNoticePreview}>{body}</div>
      )}
      {expanded && body && (
        <div className={styles.transcriptNoticeBody}>
          <pre className={styles.transcriptNoticeText}>{body}</pre>
        </div>
      )}
    </div>
  );
}

export function CompactionItem({ item }: { item: CompactionTranscriptItem }) {
  const [expanded, setExpanded] = useState(false);
  const status = item.status?.toLowerCase() || 'running';

  if (status === 'running') {
    return (
      <div
        className={styles.compactionMarker}
        data-testid={`compaction-running-${item.id}`}
        role="status"
      >
        <Spinner size={16} />
        <span>Compacting conversation…</span>
      </div>
    );
  }

  if (status === 'failed') {
    return (
      <div
        className={cn(styles.transcriptNotice, styles.transcriptNoticeAttention)}
        data-testid={`compaction-failed-${item.id}`}
        data-notice-type="compaction-failed"
      >
        <div className={styles.transcriptNoticeHeaderStatic}>
          <span
            className={cn(styles.transcriptNoticeIcon, styles.transcriptNoticeIconAttention)}
            aria-hidden="true"
          >
            <Icon name="warning" size="inline" />
          </span>
          <span className={styles.transcriptNoticeTitle}>Compaction failed</span>
        </div>
        <div className={styles.transcriptNoticePreview}>
          {item.error?.message || 'The conversation could not be compacted.'}
        </div>
      </div>
    );
  }

  const summary = item.summary || item.reason || '';
  return (
    <div
      className={styles.transcriptNotice}
      data-testid={`compaction-completed-${item.id}`}
      data-notice-type="compaction"
    >
      <button
        type="button"
        className={styles.transcriptNoticeHeader}
        onClick={() => setExpanded((value) => !value)}
        aria-expanded={expanded}
      >
        <span className={styles.transcriptNoticeIcon} aria-hidden="true">
          <Icon name="compress" size="inline" />
        </span>
        <span className={styles.transcriptNoticeTitle}>Context compacted</span>
        <span className={styles.transcriptNoticeChevron} aria-hidden="true">
          <Icon name={expanded ? 'chevronUp' : 'chevronDown'} size={16} />
        </span>
      </button>
      {!expanded && summary && (
        <div className={styles.transcriptNoticePreview}>{summary}</div>
      )}
      {expanded && (
        <div className={cn(styles.transcriptNoticeBody, styles.compactionBody)}>
          {summary ? <Markdown text={summary} /> : <span>No summary was returned.</span>}
        </div>
      )}
    </div>
  );
}

const MARKER_ICONS: Record<MarkerTranscriptItem['markerType'], IconName> = {
  agent: 'bot',
  model: 'sparkles',
  location: 'folderOpen',
};

export function SwitchedMarker({ item }: { item: MarkerTranscriptItem }) {
  return (
    <div
      className={styles.markerRow}
      data-testid={`transcript-marker-${item.markerType}-${item.id}`}
      title={item.detail}
    >
      <span className={styles.markerLine} aria-hidden="true" />
      <span className={styles.markerPill}>
        <Icon name={MARKER_ICONS[item.markerType]} size={16} />
        <span>{item.label}</span>
      </span>
      <span className={styles.markerLine} aria-hidden="true" />
    </div>
  );
}

export function StoppedIdleItem({ item }: { item: IdleTranscriptItem }) {
  const reason = item.reason?.trim();
  return (
    <div className={styles.stoppedNotice} role="status" data-testid={`transcript-idle-${item.id}`}>
      <span className={styles.stoppedPill}>
        <Icon name="stop" size={14} />
        <span>Stopped</span>
      </span>
      {reason && <span className={styles.stoppedReason}>{reason}</span>}
    </div>
  );
}
