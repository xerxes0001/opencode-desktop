import { useCallback, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../../shared/api/api';
import { useServerResync } from '../../../shared/api/events';
import {
  refreshApprovals,
  upsertForms,
  upsertPermissions,
  useApprovalsStore,
} from '../../../shared/state/approvals';
import { useConnection } from '../../../shared/state/connection';
import { useSessionsStore } from '../../../shared/state/sessions';
import { cn } from '../../../shared/utils/cn';
import {
  Button,
  EmptyState,
  Icon,
  IconButton,
  Notice,
  Screen,
  SectionLabel,
  Skeleton,
  TopBar,
} from '../../../shared/ui';
import { FormRequestCard } from './FormRequestCard';
import { PermissionCard } from './PermissionCard';
import styles from '../styles/approvals.module.css';

const MAX_SESSION_MERGES = 25;

/**
 * Requests hub. The global pending endpoints are location-scoped, so after the
 * global refresh we merge per-session pending lists for every loaded/active
 * session we know about (deduped by id inside the approvals store).
 */
export function RequestsScreen() {
  const navigate = useNavigate();
  const approvals = useApprovalsStore();
  const { status, retryNow } = useConnection();
  const { sessions, active } = useSessionsStore();

  const sessionsRef = useRef(sessions);
  sessionsRef.current = sessions;
  const activeRef = useRef(active);
  activeRef.current = active;
  const lastStatus = useRef(status);

  const hydrate = useCallback(async () => {
    await refreshApprovals();
    const ids = new Set<string>();
    for (const session of sessionsRef.current) ids.add(session.id);
    for (const id of Object.keys(activeRef.current)) ids.add(id);
    const list = Array.from(ids).slice(0, MAX_SESSION_MERGES);
    await Promise.all(
      list.map(async (id) => {
        const [permissions, forms] = await Promise.all([
          api.getSessionPermissions(id).catch(() => []),
          api.getSessionForms(id).catch(() => []),
        ]);
        upsertPermissions(permissions);
        upsertForms(forms);
      }),
    );
  }, []);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    const previous = lastStatus.current;
    lastStatus.current = status;
    if (status === 'online' && previous !== 'online') void hydrate();
  }, [status, hydrate]);

  useServerResync(() => {
    void hydrate();
  }, [hydrate]);

  const permissions = Object.values(approvals.permissions);
  const forms = Object.values(approvals.forms);
  const unavailable = status === 'offline' || status === 'unauthorized';
  const showSkeleton = !approvals.hydrated && !approvals.error && !unavailable;
  const showOfflinePlaceholder = !approvals.hydrated && !approvals.error && unavailable;
  const isEmpty = approvals.hydrated && permissions.length === 0 && forms.length === 0;

  return (
    <Screen width="reading" data-testid="requests-screen">
      <TopBar
        title="Requests"
        onBack={() => navigate('/home')}
        trailing={
          <IconButton
            icon="refresh"
            aria-label="Refresh requests"
            loading={approvals.loading}
            onClick={() => void hydrate()}
          />
        }
      />

      {approvals.error && (
        <div className={styles.requestsNotice}>
          <Notice
            tone="attention"
            title="Couldn’t load requests."
            message={approvals.error.message}
            details={approvals.error.details}
            action={
              <Button size="sm" variant="secondary" onClick={() => void hydrate()}>
                Retry
              </Button>
            }
          />
        </div>
      )}

      {unavailable && (
        <p className={styles.requestsOfflineLine}>
          <Icon name="wifiOff" size="inline" />
          Answers are disabled until the server reconnects.
        </p>
      )}

      {showSkeleton ? (
        <div className={styles.requestsSkeleton}>
          <Skeleton rows={3} height="var(--size-skeleton-row)" />
        </div>
      ) : showOfflinePlaceholder ? (
        <div className={styles.requestsNotice}>
          <Notice
            tone="info"
            title="Requests are paused offline"
            message="Reconnect to load pending permissions and questions."
            action={
              <Button size="sm" variant="secondary" onClick={() => retryNow()}>
                Retry now
              </Button>
            }
          />
        </div>
      ) : isEmpty ? (
        <EmptyState
          icon="shieldCheck"
          title="Nothing needs your decision"
          body="When the agent needs approval or asks a question, it waits here."
          data-testid="requests-empty"
        />
      ) : (
        <div className={cn(styles.requestsContent, unavailable && styles.requestsContentStale)}>
          {permissions.length > 0 && (
            <section className={styles.requestsSection}>
              <SectionLabel trailing={<span>{permissions.length}</span>}>
                Needs your decision
              </SectionLabel>
              <div className={styles.cardStack}>
                {permissions.map((request) => (
                  <PermissionCard
                    key={request.id}
                    request={request}
                    context="requests"
                    testIdPrefix="request-permission"
                  />
                ))}
              </div>
            </section>
          )}
          {forms.length > 0 && (
            <section className={styles.requestsSection}>
              <SectionLabel trailing={<span>{forms.length}</span>}>Questions</SectionLabel>
              <div className={styles.cardStack}>
                {forms.map((form) => (
                  <FormRequestCard key={form.id} form={form} testIdPrefix="request-form" />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </Screen>
  );
}
