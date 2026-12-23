import { useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { PermissionDecision, PermissionRequest } from '../../../shared/api/types';
import {
  isAlreadyHandledError,
  toAppError,
  type AppError,
} from '../../../shared/api/errors';
import {
  answerPermission,
  closeApprovalSheet,
  getApprovalsSnapshot,
  openPermissionSheet,
  refreshApprovals,
  useApprovalsStore,
  type ApprovalSheetOrigin,
} from '../../../shared/state/approvals';
import { useConnection } from '../../../shared/state/connection';
import { toast } from '../../../shared/state/toast';
import {
  Button,
  CopyButton,
  Icon,
  Mark,
  Notice,
  Sheet,
  TextArea,
} from '../../../shared/ui';
import {
  permissionActionIcon,
  permissionContextLine,
  permissionTitle,
} from '../lib/permissionTitle';
import { sessionLabel, sessionProjectName, useSessionMeta } from '../lib/sessionMeta';
import { AlwaysAllowDialog } from './AlwaysAllowDialog';
import styles from '../styles/approvals.module.css';

export interface PermissionSheetProps {
  request: PermissionRequest;
  origin?: ApprovalSheetOrigin;
}

function currentSessionFromPath(pathname: string): string | null {
  const match = /^\/session\/([^/]+)/.exec(pathname);
  return match ? decodeURIComponent(match[1]) : null;
}

export function PermissionSheet({ request, origin }: PermissionSheetProps) {
  const { permissions } = useApprovalsStore();
  const { status } = useConnection();
  const location = useLocation();
  const navigate = useNavigate();
  const session = useSessionMeta(request.sessionID);

  const [pending, setPending] = useState<PermissionDecision | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [rejectMessage, setRejectMessage] = useState('');
  const [alwaysOpen, setAlwaysOpen] = useState(false);
  const lastAttempt = useRef<{ decision: PermissionDecision; message?: string } | null>(null);

  const title = permissionTitle(request);
  const contextLine = permissionContextLine(request, title);
  const resources = (request.resources ?? []).filter(
    (item): item is string => typeof item === 'string' && item.length > 0,
  );
  const save = (request.save ?? []).filter(
    (item): item is string => typeof item === 'string' && item.length > 0,
  );
  const resourceIcon = permissionActionIcon(request.action);
  const unavailable = status === 'offline' || status === 'unauthorized';
  const submitting = pending !== null;

  const pendingList = useMemo(() => Object.values(permissions), [permissions]);
  const inList = pendingList.findIndex((item) => item.id === request.id);
  const index = inList >= 0 ? inList + 1 : pendingList.length + 1;
  const total = inList >= 0 ? pendingList.length : pendingList.length + 1;

  const currentSessionID = currentSessionFromPath(location.pathname);
  const showSessionContext = currentSessionID !== request.sessionID;
  const sessionContext = showSessionContext
    ? [sessionLabel(session), sessionProjectName(session)].filter(Boolean).join(' · ')
    : '';

  const close = () => {
    if (submitting) return;
    closeApprovalSheet();
  };

  const submit = async (decision: PermissionDecision, message?: string) => {
    lastAttempt.current = { decision, message };
    setPending(decision);
    setError(null);
    try {
      await answerPermission(request, decision, message);
      toast({
        message:
          decision === 'once' ? 'Allowed once' : decision === 'always' ? 'Always allowed' : 'Denied',
        tone: 'success',
      });
      const remaining = Object.values(getApprovalsSnapshot().permissions).filter(
        (item) => item.id !== request.id,
      );
      if (remaining.length > 0) openPermissionSheet(remaining[0], origin);
    } catch (caught) {
      if (isAlreadyHandledError(caught)) {
        toast({ message: 'Already handled elsewhere.' });
        closeApprovalSheet();
        void refreshApprovals();
        return;
      }
      setError(toAppError(caught));
    } finally {
      setPending(null);
    }
  };

  const goToSource = () => {
    const sourceId = request.source?.id;
    if (!sourceId) return;
    closeApprovalSheet();
    navigate(`/session/${encodeURIComponent(request.sessionID)}?focusTool=${encodeURIComponent(sourceId)}`);
  };

  return (
    <>
      <Sheet
        open
        onClose={close}
        dismissible={!submitting}
        showClose={!submitting}
        aria-label="Permission request"
        data-testid="permission-sheet"
        className={styles.permissionSheet}
        footerClassName={styles.sheetFooterFlush}
        footer={
          <div className={styles.applyBar} data-testid="permission-apply-bar">
            {error && (
              <Notice
                tone="attention"
                title="Couldn’t send your answer."
                message={error.message}
                details={error.details}
                action={
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      const attempt = lastAttempt.current;
                      void submit(attempt?.decision ?? 'once', attempt?.message);
                    }}
                    disabled={submitting}
                  >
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
            {rejecting ? (
              <>
                <TextArea
                  label="Message to the agent (optional)"
                  value={rejectMessage}
                  onChange={(event) => setRejectMessage(event.target.value)}
                  placeholder="Tell the agent why, or what to do instead (optional)"
                  rows={3}
                  maxLength={2000}
                  data-testid="permission-reject-message"
                  disabled={submitting}
                />
                <Button
                  variant="attentionFill"
                  size="lg"
                  fullWidth
                  loading={pending === 'reject'}
                  disabled={unavailable || submitting}
                  data-testid="permission-reject-send"
                  onClick={() => void submit('reject', rejectMessage)}
                >
                  Send rejection
                </Button>
                <Button
                  variant="ghost"
                  size="lg"
                  fullWidth
                  disabled={submitting}
                  data-testid="permission-reject-back"
                  onClick={() => setRejecting(false)}
                >
                  Back
                </Button>
              </>
            ) : (
              <>
                <Button
                  variant="primary"
                  size="lg"
                  fullWidth
                  leadingIcon="check"
                  loading={pending === 'once'}
                  disabled={unavailable || submitting}
                  data-testid="permission-allow-once"
                  onClick={() => void submit('once')}
                >
                  {pending === 'once' ? 'Sending…' : 'Allow once'}
                </Button>
                <Button
                  variant="secondary"
                  size="lg"
                  fullWidth
                  disabled={unavailable || submitting}
                  data-testid="permission-allow-always"
                  onClick={() => setAlwaysOpen(true)}
                >
                  Always allow
                </Button>
                <Button
                  variant="ghost"
                  size="lg"
                  fullWidth
                  className={styles.rejectButton}
                  disabled={unavailable || submitting}
                  data-testid="permission-reject"
                  onClick={() => setRejecting(true)}
                >
                  Reject…
                </Button>
              </>
            )}
          </div>
        }
      >
        <header className={styles.sheetHeader}>
          <Mark icon="shield" tone="attention" size="sm" />
          <div className={styles.sheetHeaderText}>
            {total > 1 && (
              <span className={styles.queueCount}>
                {index} of {total}
              </span>
            )}
            <h2 className={styles.sheetTitle} data-testid="permission-title">
              {title}
            </h2>
            {sessionContext && <span className={styles.sheetContext}>{sessionContext}</span>}
          </div>
        </header>

        {contextLine && <p className={styles.contextLine}>{contextLine}</p>}

        <div className={styles.resourcesCard} data-testid="permission-resources">
          {resources.length > 0 ? (
            resources.map((resource, indexInList) => (
              <div key={`${resource}-${indexInList}`} className={styles.resourceRow}>
                <Icon name={resourceIcon} size="inline" />
                <span className={styles.resourceRowText}>{resource}</span>
                <CopyButton
                  iconOnly
                  text={resource}
                  ariaLabel={`Copy ${resource}`}
                  toastMessage="Copied"
                />
              </div>
            ))
          ) : (
            <span className={styles.mutedText}>No resource specified.</span>
          )}
        </div>

        {save.length > 0 && (
          <div className={styles.saveBlock}>
            <span className={styles.saveLabel}>Always allow would also cover</span>
            <div className={styles.saveChips}>
              {save.map((pattern) => (
                <span key={pattern} className={styles.saveChip}>
                  {pattern}
                </span>
              ))}
            </div>
            <p className={styles.helperText}>OpenCode will remember this choice for this project.</p>
          </div>
        )}

        {request.source?.type === 'tool' && request.source.id && (
          <div>
            <Button
              variant="secondary"
              size="sm"
              leadingIcon="code"
              data-testid="permission-source-chip"
              onClick={goToSource}
            >
              From tool call
            </Button>
          </div>
        )}
      </Sheet>

      <AlwaysAllowDialog
        open={alwaysOpen}
        request={request}
        busy={pending === 'always'}
        onCancel={() => setAlwaysOpen(false)}
        onConfirm={() => {
          void submit('always').then(() => setAlwaysOpen(false));
        }}
      />
    </>
  );
}
