import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { PermissionDecision, PermissionRequest } from '../../../shared/api/types';
import {
  isAlreadyHandledError,
  toAppError,
  type AppError,
} from '../../../shared/api/errors';
import { useServerEvents } from '../../../shared/api/events';
import {
  answerPermission,
  openPermissionSheet,
  refreshApprovals,
  useApprovalsStore,
} from '../../../shared/state/approvals';
import { useConnection } from '../../../shared/state/connection';
import { toast } from '../../../shared/state/toast';
import { cn } from '../../../shared/utils/cn';
import {
  Button,
  Card,
  CopyButton,
  Icon,
  Mark,
  Notice,
} from '../../../shared/ui';
import {
  permissionResourcePreview,
  permissionTitle,
  truncateResource,
} from '../lib/permissionTitle';
import { sessionLabel, sessionProjectName, useSessionMeta } from '../lib/sessionMeta';
import { AlwaysAllowDialog } from './AlwaysAllowDialog';
import styles from '../styles/approvals.module.css';

export interface PermissionCardProps {
  request: PermissionRequest;
  variant?: 'default' | 'compact';
  context?: 'home' | 'chat' | 'requests';
  testIdPrefix?: string;
  className?: string;
  onOpen?: () => void;
}

export function PermissionCard({
  request,
  variant = 'default',
  context = 'chat',
  testIdPrefix = 'permission-card',
  className,
  onOpen,
}: PermissionCardProps) {
  const { permissions } = useApprovalsStore();
  const { status } = useConnection();
  const navigate = useNavigate();
  const session = useSessionMeta(context === 'requests' ? request.sessionID : null);
  const [busy, setBusy] = useState<PermissionDecision | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  const [quiet, setQuiet] = useState<string | null>(null);
  const [alwaysOpen, setAlwaysOpen] = useState(false);
  const [seenInStore, setSeenInStore] = useState(() => Boolean(permissions[request.id]));
  const localAction = useRef(false);
  const lastAttempt = useRef<{ decision: PermissionDecision; message?: string } | null>(null);

  const title = permissionTitle(request);
  const preview = permissionResourcePreview(request);
  const unavailable = status === 'offline' || status === 'unauthorized';
  const resourcesText = (request.resources ?? []).join('\n');

  useEffect(() => {
    if (permissions[request.id]) setSeenInStore(true);
  }, [permissions, request.id]);

  useEffect(() => {
    if (!seenInStore || permissions[request.id] || quiet || localAction.current) return;
    setQuiet('Already handled.');
  }, [permissions, request.id, seenInStore, quiet]);

  useServerEvents(
    (event) => {
      if (event.type !== 'permission.replied') return;
      const data = (event.data ?? {}) as Record<string, unknown>;
      const requestID =
        typeof data.requestID === 'string'
          ? data.requestID
          : typeof data.id === 'string'
            ? data.id
            : null;
      if (requestID !== request.id) return;
      setQuiet('Handled elsewhere.');
      toast({ message: 'Handled elsewhere.' });
    },
    [request.id],
  );

  const open = () => {
    if (quiet) return;
    if (onOpen) onOpen();
    else openPermissionSheet(request, context);
  };

  const submit = async (decision: PermissionDecision, message?: string) => {
    lastAttempt.current = { decision, message };
    setBusy(decision);
    setError(null);
    try {
      await answerPermission(request, decision, message);
      localAction.current = true;
      setQuiet(decision === 'reject' ? 'Denied.' : 'Answered.');
      toast({
        message: decision === 'once' ? 'Allowed once' : decision === 'always' ? 'Always allowed' : 'Denied',
        tone: 'success',
      });
    } catch (caught) {
      if (isAlreadyHandledError(caught)) {
        localAction.current = true;
        setQuiet('Already handled.');
        toast({ message: 'Already handled.' });
        void refreshApprovals();
        return;
      }
      setError(toAppError(caught));
    } finally {
      setBusy(null);
    }
  };

  const retry = () => {
    const attempt = lastAttempt.current;
    if (attempt) void submit(attempt.decision, attempt.message);
  };

  return (
    <>
      <Card
        variant="surface2"
        attentionEdge
        className={cn(
          styles.permissionCard,
          variant === 'compact' && styles.permissionCardCompact,
          className,
        )}
        data-testid={`${testIdPrefix}-${request.id}`}
      >
        {quiet ? (
          <div className={styles.quietRow} role="status">
            <Icon name="checkCircle" size="sm" />
            <span>{quiet}</span>
          </div>
        ) : (
          <>
            <div className={styles.cardHeader}>
              <Mark
                icon="shield"
                tone="attention"
                size={variant === 'compact' ? 'sm' : 'md'}
              />
              <div className={styles.cardHeaderText}>
                <span className={styles.overline}>Needs your decision</span>
                <button type="button" className={styles.titleButton} onClick={open}>
                  <span className={styles.cardTitle}>{title}</span>
                </button>
                {request.message?.trim() && request.message.trim() !== title && (
                  <span className={styles.cardMessage}>{request.message}</span>
                )}
                <span className={styles.cardSupporting}>
                  The agent waits until you answer. Nothing is lost.
                </span>
              </div>
            </div>

            {context === 'requests' && session && (
              <button
                type="button"
                className={styles.sessionLine}
                onClick={() => navigate(`/session/${encodeURIComponent(request.sessionID)}`)}
              >
                <Icon name="message" size="inline" />
                <span className={styles.sessionLineText}>
                  {sessionLabel(session) ?? 'Conversation'}
                </span>
                {sessionProjectName(session) && (
                  <span className={styles.sessionLineMeta}>{sessionProjectName(session)}</span>
                )}
              </button>
            )}

            {preview && (
              <div className={styles.resourceBox}>
                <span className={styles.resourceText} title={resourcesText}>
                  {preview.first}
                  {preview.extra > 0 && (
                    <span className={styles.resourceMore}> +{preview.extra} more</span>
                  )}
                </span>
                <CopyButton
                  iconOnly
                  text={resourcesText}
                  ariaLabel="Copy resources"
                  toastMessage="Resources copied"
                />
              </div>
            )}

            {error && (
              <Notice
                tone="attention"
                title="Couldn’t send your answer."
                message={error.message}
                details={error.details}
                action={
                  <Button size="sm" variant="secondary" onClick={retry} disabled={busy !== null}>
                    Retry
                  </Button>
                }
              />
            )}

            {unavailable && (
              <p className={styles.disabledHint}>
                <Icon name="wifiOff" size="inline" />
                Answers are disabled while offline.
              </p>
            )}

            <div className={styles.cardActionRow}>
              <Button
                variant="secondary"
                size="sm"
                className={styles.denyButton}
                disabled={busy !== null || unavailable}
                loading={busy === 'reject'}
                onClick={() => void submit('reject')}
              >
                {busy === 'reject' ? 'Sending…' : 'Deny'}
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={busy !== null || unavailable}
                loading={busy === 'once'}
                onClick={() => void submit('once')}
              >
                {busy === 'once' ? 'Sending…' : 'Allow once'}
              </Button>
            </div>

            <Button
              variant="secondary"
              size="sm"
              fullWidth
              disabled={busy !== null || unavailable}
              onClick={() => setAlwaysOpen(true)}
            >
              Always allow
              {request.save?.[0] ? ` ${truncateResource(request.save[0], 24)}` : ''}
            </Button>

            <div className={styles.cardFooterRow}>
              <Button variant="ghost" size="sm" onClick={open}>
                {context === 'requests' ? 'Review' : 'Details'}
              </Button>
            </div>
          </>
        )}
      </Card>

      <AlwaysAllowDialog
        open={alwaysOpen}
        request={request}
        busy={busy === 'always'}
        onCancel={() => setAlwaysOpen(false)}
        onConfirm={() => {
          void submit('always').then(() => setAlwaysOpen(false));
        }}
      />
    </>
  );
}
