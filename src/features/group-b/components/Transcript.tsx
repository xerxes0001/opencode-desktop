import type { ReactNode } from 'react';
import type { EventEnvelope } from '../../../shared/api/types';
import { Notice, Spinner } from '../../../shared/ui';
import { formatDuration } from '../../../shared/utils/time';
import type {
  AssistantTranscriptItem,
  IdleTranscriptItem,
  LiveRetry,
  TranscriptItem,
} from '../state/projection';
import { isAssistantFailure } from '../state/projection';
import {
  AssistantFailureContent,
  AssistantMessageView,
  FailedReplyActions,
  IdleFailureNotice,
  UserMessageView,
} from './MessageView';
import { CompactionItem, StoppedIdleItem, SwitchedMarker, TranscriptNotice } from './TranscriptNotices';
import { ShellCard } from './ToolCards';
import styles from './conversation.module.css';

export function latestActionableFailureIndex(items: TranscriptItem[]): number {
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const item = items[index];
    if (item.kind === 'assistant' && isAssistantFailure(item)) return index;
    if (item.kind === 'idle' && item.outcome === 'failed') return index;
  }
  return -1;
}

export interface TranscriptProps {
  items: TranscriptItem[];
  now: number;
  isBusy: boolean;
  liveRetry: LiveRetry | null;
  failedActions: FailedReplyActions;
  wrapperClassName?: string;
  itemClassName?: string;
}

function RetryScheduledNotice({
  retry,
  now,
}: {
  retry: LiveRetry;
  now: number;
}) {
  let label = 'Retrying…';
  if (typeof retry.at === 'number' && Number.isFinite(retry.at)) {
    const remaining = Math.max(0, Math.ceil((retry.at - now) / 1000));
    label = remaining > 0 ? `Retrying in ${remaining}s…` : 'Retrying now…';
  }
  const detailParts: string[] = [];
  if (retry.attempt !== undefined) detailParts.push(`Attempt ${retry.attempt}`);
  if (retry.error?.message) detailParts.push(retry.error.message);
  return (
    <Notice
      tone="progress"
      icon="refresh"
      title={label}
      message={detailParts.length ? detailParts.join(' · ') : 'Waiting to retry.'}
      className={styles.retryNotice}
      data-testid="chat-retry-scheduled"
    />
  );
}

export function Transcript({
  items,
  now,
  isBusy,
  liveRetry,
  failedActions,
  wrapperClassName,
  itemClassName,
}: TranscriptProps) {
  const latestFailureIndex = latestActionableFailureIndex(items);
  const hasStreamingAssistant = items.some(
    (item) => item.kind === 'assistant' && item.streaming,
  );

  const rows: ReactNode[] = [];
  items.forEach((item, index) => {
    const wrapperClass = itemClassName;
    if (item.kind === 'user') {
      rows.push(
        <div
          key={`item-${item.id}`}
          className={wrapperClass}
          data-testid={`chat-message-${item.id}`}
          data-message-kind="user"
        >
          <UserMessageView item={item} />
        </div>,
      );
      return;
    }

    if (item.kind === 'assistant') {
      const actionable = index === latestFailureIndex;
      const showFailure = isAssistantFailure(item) || item.finish === 'content-filter' || item.finish === 'content_filter';
      rows.push(
        <div
          key={`item-${item.id}`}
          className={wrapperClass}
          data-testid={`chat-message-${item.id}`}
          data-message-kind="assistant"
        >
          <AssistantMessageView item={item} now={now} />
          {showFailure && (
            <div className={styles.assistantFailureArea}>
              <AssistantFailureContent
                item={item}
                actionable={actionable}
                actions={failedActions}
              />
            </div>
          )}
        </div>,
      );
      return;
    }

    if (item.kind === 'notice') {
      rows.push(
        <div
          key={`item-${item.id}`}
          className={wrapperClass}
          data-testid={`chat-message-${item.id}`}
          data-message-kind="notice"
        >
          <TranscriptNotice item={item} />
        </div>,
      );
      return;
    }

    if (item.kind === 'marker') {
      rows.push(
        <div
          key={`item-${item.id}`}
          className={wrapperClass}
          data-testid={`chat-message-${item.id}`}
          data-message-kind="marker"
        >
          <SwitchedMarker item={item} />
        </div>,
      );
      return;
    }

    if (item.kind === 'shell') {
      rows.push(
        <div
          key={`item-${item.id}`}
          className={wrapperClass}
          data-testid={`chat-message-${item.id}`}
          data-message-kind="shell"
        >
          <ShellCard item={item} />
        </div>,
      );
      return;
    }

    if (item.kind === 'compaction') {
      rows.push(
        <div
          key={`item-${item.id}`}
          className={wrapperClass}
          data-testid={`chat-message-${item.id}`}
          data-message-kind="compaction"
        >
          <CompactionItem item={item} />
        </div>,
      );
      return;
    }

    if (item.kind === 'idle') {
      if (item.outcome === 'succeeded') return;
      if (item.outcome === 'interrupted') {
        rows.push(
          <div
            key={`item-${item.id}`}
            className={wrapperClass}
            data-testid={`chat-message-${item.id}`}
            data-message-kind="idle"
          >
            <StoppedIdleItem item={item} />
          </div>,
        );
        return;
      }
      if (item.outcome === 'failed') {
        rows.push(
          <div
            key={`item-${item.id}`}
            className={wrapperClass}
            data-testid={`chat-message-${item.id}`}
            data-message-kind="idle"
          >
            <IdleFailureNotice
              item={item}
              actionable={index === latestFailureIndex}
              actions={failedActions}
            />
          </div>,
        );
      }
    }
  });

  return (
    <div className={wrapperClassName}>
      {rows}
      {liveRetry && <RetryScheduledNotice retry={liveRetry} now={now} />}
      {isBusy && !hasStreamingAssistant && (
        <div className={styles.workingRow} role="status" data-testid="chat-working">
          <Spinner size={16} />
          <span>Working…</span>
        </div>
      )}
    </div>
  );
}

/** Formats a retry countdown without leaking unrelated state into tests. */
export function formatRetryCountdown(at: number | undefined, now: number): string {
  if (typeof at !== 'number' || !Number.isFinite(at)) return '';
  return formatDuration(Math.max(0, at - now));
}
