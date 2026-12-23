import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { InboxItem, PromptDelivery } from '../../../shared/api/types';
import { useSettings } from '../../../shared/state/settings';
import { Button, Dialog, Icon, type IconName, Sheet } from '../../../shared/ui';
import { cn } from '../../../shared/utils/cn';
import type { OfflineQueueItem } from '../state/drafts';
import styles from './conversation.module.css';

export type PendingEntry =
  | {
      key: string;
      source: 'local';
      id: string;
      time: number;
      status: 'queued' | 'failed';
      item: OfflineQueueItem;
      text: string;
    }
  | {
      key: string;
      source: 'inbox';
      id: string;
      time: number;
      item: InboxItem;
      text: string;
    };

export function inboxItemText(item: InboxItem): string {
  const payload = item.payload;
  if (payload && typeof payload === 'object') {
    const text = (payload as Record<string, unknown>).text;
    if (typeof text === 'string' && text.trim()) return text;
  }
  if (typeof item.text === 'string' && item.text.trim()) return item.text;
  switch (item.type) {
    case 'synthetic':
      return 'Context update';
    case 'compaction':
      return 'Conversation compaction';
    case 'move':
      return 'Location change';
    default:
      return 'Pending message';
  }
}

export function inboxDelivery(item: InboxItem): PromptDelivery {
  return item.delivery === 'queue' ? 'queue' : 'steer';
}

export function pendingStatusMeta(entry: PendingEntry): {
  icon: IconName;
  label: string;
  attention: boolean;
} {
  if (entry.source === 'local') {
    if (entry.status === 'failed') {
      return { icon: 'warning', label: 'Not sent', attention: true };
    }
    return { icon: 'clock', label: 'Queued — will send when reconnected', attention: false };
  }
  if (entry.item.type === 'user') {
    if (inboxDelivery(entry.item) === 'queue') {
      return { icon: 'hourglass', label: 'Waiting for this run to finish', attention: false };
    }
    return { icon: 'bolt', label: 'Sending at next step', attention: false };
  }
  return { icon: 'sparkles', label: 'Context update pending', attention: false };
}

function buildEntries(
  localItems: OfflineQueueItem[],
  inboxItems: InboxItem[],
): PendingEntry[] {
  const entries: PendingEntry[] = [];
  inboxItems.forEach((item, index) => {
    const time =
      typeof item.time?.created === 'number'
        ? item.time.created
        : typeof item.timeCreated === 'number'
          ? item.timeCreated
          : index;
    entries.push({
      key: `inbox:${item.id}`,
      source: 'inbox',
      id: item.id,
      time,
      item,
      text: inboxItemText(item),
    });
  });
  localItems.forEach((item, index) => {
    entries.push({
      key: `local:${item.id}`,
      source: 'local',
      id: item.id,
      time: item.createdAt || 1000 + index,
      status: item.status,
      item,
      text: item.text || 'Attachment',
    });
  });
  entries.sort((a, b) => a.time - b.time);
  return entries;
}

export interface PendingSendsProps {
  localItems: OfflineQueueItem[];
  inboxItems: InboxItem[];
  onEditLocal: (item: OfflineQueueItem) => void;
  onDiscardLocal: (item: OfflineQueueItem) => Promise<void> | void;
  onToggleDelivery: (item: InboxItem, delivery: PromptDelivery) => Promise<boolean>;
  onCancelInbox: (item: InboxItem) => Promise<boolean>;
}

type ConfirmState =
  | { kind: 'discard-local'; item: OfflineQueueItem; entry: PendingEntry }
  | { kind: 'cancel-inbox'; item: InboxItem; entry: PendingEntry }
  | null;

export function PendingSends({
  localItems,
  inboxItems,
  onEditLocal,
  onDiscardLocal,
  onToggleDelivery,
  onCancelInbox,
}: PendingSendsProps) {
  const settings = useSettings();
  const entries = useMemo(() => buildEntries(localItems, inboxItems), [localItems, inboxItems]);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [ghosts, setGhosts] = useState<PendingEntry[]>([]);
  const previousKeysRef = useRef<string[]>([]);
  const previousEntryRef = useRef<Map<string, PendingEntry>>(new Map());
  const timersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);

  useEffect(() => {
    const currentMap = new Map(entries.map((entry) => [entry.key, entry]));
    const previousKeys = previousKeysRef.current;
    const previousMap = previousEntryRef.current;
    const removed = previousKeys
      .filter((key) => !currentMap.has(key))
      .map((key) => previousMap.get(key))
      .filter((entry): entry is PendingEntry => Boolean(entry));
    if (removed.length && !settings.reduceMotion) {
      setGhosts((existing) => {
        const byKey = new Map(existing.map((entry) => [entry.key, entry]));
        for (const entry of removed) byKey.set(entry.key, entry);
        return Array.from(byKey.values());
      });
      const timer = setTimeout(() => {
        setGhosts((existing) =>
          existing.filter((ghost) => !removed.some((removedEntry) => removedEntry.key === ghost.key)),
        );
      }, 150);
      timersRef.current.push(timer);
    } else if (removed.length) {
      setGhosts((existing) =>
        existing.filter((ghost) => !removed.some((removedEntry) => removedEntry.key === ghost.key)),
      );
    }
    previousKeysRef.current = entries.map((entry) => entry.key);
    previousEntryRef.current = currentMap;
  }, [entries, settings.reduceMotion]);

  useEffect(
    () => () => {
      for (const timer of timersRef.current) clearTimeout(timer);
      timersRef.current = [];
    },
    [],
  );

  const renderedEntries = useMemo(() => {
    const currentKeys = new Set(entries.map((entry) => entry.key));
    const ghostEntries = ghosts.filter((ghost) => !currentKeys.has(ghost.key));
    return [...entries, ...ghostEntries];
  }, [entries, ghosts]);

  const selectedEntry =
    selectedKey === null
      ? null
      : renderedEntries.find((entry) => entry.key === selectedKey) ??
        entries.find((entry) => entry.key === selectedKey) ??
        null;

  useEffect(() => {
    if (selectedKey && !entries.some((entry) => entry.key === selectedKey)) {
      setSelectedKey(null);
    }
  }, [entries, selectedKey]);

  const closeConfirm = useCallback(() => {
    if (busyAction) return;
    setConfirm(null);
  }, [busyAction]);

  const handleEditLocal = (entry: Extract<PendingEntry, { source: 'local' }>) => {
    setSelectedKey(null);
    onEditLocal(entry.item);
  };

  const submitToggle = async (entry: Extract<PendingEntry, { source: 'inbox' }>) => {
    if (entry.item.type !== 'user' || busyAction) return;
    const next: PromptDelivery = inboxDelivery(entry.item) === 'steer' ? 'queue' : 'steer';
    setBusyAction('toggle');
    try {
      const ok = await onToggleDelivery(entry.item, next);
      if (ok) setSelectedKey(null);
    } finally {
      setBusyAction(null);
    }
  };

  const submitConfirm = async () => {
    if (!confirm || busyAction) return;
    setBusyAction('confirm');
    try {
      if (confirm.kind === 'discard-local') {
        await onDiscardLocal(confirm.item);
        setConfirm(null);
      } else {
        const ok = await onCancelInbox(confirm.item);
        if (ok) {
          setConfirm(null);
          setSelectedKey(null);
        }
      }
    } finally {
      setBusyAction(null);
    }
  };

  if (renderedEntries.length === 0) return null;

  const selectedLocal =
    selectedEntry?.source === 'local' ? selectedEntry : null;
  const selectedInbox =
    selectedEntry?.source === 'inbox' ? selectedEntry : null;
  const selectedStatus = selectedEntry ? pendingStatusMeta(selectedEntry) : null;
  const isGhostSelected =
    selectedKey !== null && !entries.some((entry) => entry.key === selectedKey);

  return (
    <>
      <div className={styles.pendingStrip} data-testid="pending-sends-strip">
        {renderedEntries.map((entry) => {
          const meta = pendingStatusMeta(entry);
          const isGhost = isGhostSelected ? entry.key === selectedKey : false;
          const currentKeys = new Set(entries.map((item) => item.key));
          const fading = !currentKeys.has(entry.key);
          return (
            <button
              key={entry.key}
              type="button"
              className={cn(
                styles.pendingBubble,
                entry.source === 'local' &&
                  entry.status === 'failed' &&
                  styles.pendingBubbleFailed,
                fading && styles.pendingFading,
              )}
              onClick={() => setSelectedKey(entry.key)}
              data-testid={`pending-send-${entry.id}`}
              title={entry.text}
            >
              <span
                className={cn(
                  styles.pendingStatus,
                  meta.attention && styles.pendingStatusAttention,
                )}
              >
                <Icon name={meta.icon} size={14} />
                <span>{meta.label}</span>
              </span>
              <span className={styles.pendingText}>{entry.text}</span>
            </button>
          );
        })}
      </div>

      <Sheet
        open={selectedEntry !== null && !isGhostSelected}
        onClose={() => {
          if (!busyAction) setSelectedKey(null);
        }}
        title="Pending message"
        data-testid="pending-send-actions"
        footer={
          selectedLocal ? (
            <div className={styles.sheetActionStack}>
              <Button
                variant="secondary"
                size="md"
                fullWidth
                leadingIcon="edit"
                onClick={() => handleEditLocal(selectedLocal)}
                disabled={Boolean(busyAction)}
              >
                Edit
              </Button>
              <Button
                variant="attention"
                size="md"
                fullWidth
                leadingIcon="trash"
                onClick={() => {
                  setSelectedKey(null);
                  setConfirm({
                    kind: 'discard-local',
                    item: selectedLocal.item,
                    entry: selectedLocal,
                  });
                }}
                disabled={Boolean(busyAction)}
              >
                Discard
              </Button>
            </div>
          ) : selectedInbox ? (
            <div className={styles.sheetActionStack}>
              {selectedInbox.item.type === 'user' && (
                <Button
                  variant="secondary"
                  size="md"
                  fullWidth
                  loading={busyAction === 'toggle'}
                  disabled={Boolean(busyAction)}
                  leadingIcon={
                    inboxDelivery(selectedInbox.item) === 'steer' ? 'hourglass' : 'bolt'
                  }
                  onClick={() => void submitToggle(selectedInbox)}
                >
                  {inboxDelivery(selectedInbox.item) === 'steer'
                    ? 'Wait for this run'
                    : 'Send now'}
                </Button>
              )}
              <Button
                variant="attention"
                size="md"
                fullWidth
                leadingIcon="xCircle"
                onClick={() => {
                  setSelectedKey(null);
                  setConfirm({
                    kind: 'cancel-inbox',
                    item: selectedInbox.item,
                    entry: selectedInbox,
                  });
                }}
                disabled={Boolean(busyAction)}
              >
                Cancel
              </Button>
            </div>
          ) : undefined
        }
      >
        {selectedEntry && selectedStatus && (
          <div className={styles.pendingSheetBody}>
            <div className={styles.pendingStatus}>
              <Icon name={selectedStatus.icon} size={14} />
              <span>{selectedStatus.label}</span>
            </div>
            <div className={styles.pendingSheetText}>{selectedEntry.text}</div>
          </div>
        )}
      </Sheet>

      <Dialog
        open={confirm !== null}
        onClose={closeConfirm}
        dismissible={!busyAction}
        showClose={!busyAction}
        title={
          confirm?.kind === 'discard-local'
            ? 'Discard this queued message?'
            : 'Cancel this pending message?'
        }
        description={
          confirm?.kind === 'discard-local'
            ? 'It hasn’t been sent.'
            : 'It won’t be sent.'
        }
        footer={
          <>
            <Button
              variant="ghost"
              size="md"
              onClick={closeConfirm}
              disabled={Boolean(busyAction)}
            >
              {confirm?.kind === 'discard-local' ? 'Cancel' : 'Keep'}
            </Button>
            <Button
              variant="attention"
              size="md"
              loading={busyAction === 'confirm'}
              disabled={Boolean(busyAction)}
              onClick={() => void submitConfirm()}
            >
              {confirm?.kind === 'discard-local' ? 'Discard' : 'Cancel message'}
            </Button>
          </>
        }
        data-testid="pending-confirm-dialog"
      >
        {confirm && (
          <div className={styles.pendingConfirmPreview}>{confirm.entry.text}</div>
        )}
      </Dialog>
    </>
  );
}
