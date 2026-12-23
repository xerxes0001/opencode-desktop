import { useEffect, useRef, useState } from 'react';
import type { FormInfo } from '../../../shared/api/types';
import { useServerEvents } from '../../../shared/api/events';
import { useApprovalsStore, openFormSheet } from '../../../shared/state/approvals';
import { cn } from '../../../shared/utils/cn';
import { Button, Card, Icon, Mark } from '../../../shared/ui';
import { sessionLabel, useSessionMeta } from '../lib/sessionMeta';
import styles from '../styles/approvals.module.css';

export interface FormRequestCardProps {
  form: FormInfo;
  testIdPrefix?: string;
  className?: string;
  onOpen?: () => void;
}

export function FormRequestCard({
  form,
  testIdPrefix = 'form-request-card',
  className,
  onOpen,
}: FormRequestCardProps) {
  const { forms } = useApprovalsStore();
  const session = useSessionMeta(form.sessionID === 'global' ? null : form.sessionID);
  const [resolved, setResolved] = useState<'answered' | 'dismissed' | null>(null);
  const [seenInStore, setSeenInStore] = useState(() => Boolean(forms[form.id]));
  const localAction = useRef(false);

  const questionCount = form.fields.length;
  const origin = testIdPrefix === 'request-form' ? 'requests' : 'chat';
  const originText =
    form.sessionID === 'global'
      ? 'Asked by an MCP server'
      : `Asked by the agent${sessionLabel(session) ? ` · ${sessionLabel(session)}` : ''}`;

  useEffect(() => {
    if (forms[form.id]) setSeenInStore(true);
  }, [forms, form.id]);

  useEffect(() => {
    if (!seenInStore || forms[form.id] || resolved || localAction.current) return;
    setResolved('answered');
  }, [forms, form.id, seenInStore, resolved]);

  useServerEvents(
    (event) => {
      const data = (event.data ?? {}) as Record<string, unknown>;
      const id = typeof data.id === 'string' ? data.id : typeof data.formID === 'string' ? data.formID : null;
      if (event.type === 'form.replied' && id === form.id) {
        localAction.current = true;
        setResolved('answered');
      }
      if (event.type === 'form.cancelled' && id === form.id) {
        localAction.current = true;
        setResolved('dismissed');
      }
    },
    [form.id],
  );

  const open = () => {
    if (resolved) return;
    if (onOpen) onOpen();
    else openFormSheet(form, origin);
  };

  return (
    <Card
      variant="surface2"
      className={cn(styles.formRequestCard, className)}
      data-testid={`${testIdPrefix}-${form.id}`}
    >
      <div className={styles.formRequestRow}>
        <Mark icon="listChecks" tone={resolved ? 'success' : 'accent'} size="sm" />
        <button type="button" className={styles.formRequestText} onClick={open} disabled={Boolean(resolved)}>
          <span className={styles.formRequestTitle}>{form.title}</span>
          <span className={styles.formRequestCaption}>
            {resolved === 'answered'
              ? 'Answered'
              : resolved === 'dismissed'
                ? 'Dismissed'
                : `${originText} · ${questionCount} ${
                    questionCount === 1 ? 'question' : 'questions'
                  }`}
          </span>
        </button>
        {resolved ? (
          <span className={styles.formResolvedIcon} aria-label={resolved === 'answered' ? 'Answered' : 'Dismissed'}>
            <Icon name={resolved === 'answered' ? 'checkCircle' : 'close'} size="sm" />
          </span>
        ) : (
          <Button variant="tonal" size="sm" onClick={open}>
            Answer
          </Button>
        )}
      </div>
    </Card>
  );
}
