import { useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { FormAnswerValue, FormInfo } from '../../../shared/api/types';
import { isAlreadyHandledError, toAppError } from '../../../shared/api/errors';
import {
  answerForm,
  cancelForm,
  closeApprovalSheet,
  refreshApprovals,
} from '../../../shared/state/approvals';
import { useConnection } from '../../../shared/state/connection';
import { toast } from '../../../shared/state/toast';
import { cn } from '../../../shared/utils/cn';
import {
  Button,
  Dialog,
  Icon,
  IconButton,
  Mark,
  Notice,
  Sheet,
} from '../../../shared/ui';
import {
  buildAnswerPayload,
  hasAnswers,
  initialAnswers,
  isFieldActive,
  validateForm,
  type FormAnswers,
  type FormErrors,
} from '../lib/formLogic';
import { sessionLabel, useSessionMeta } from '../lib/sessionMeta';
import { useModal } from '../../../shared/ui/useModal';
import { FormFieldControl } from './FormFieldControl';
import styles from '../styles/approvals.module.css';

export interface FormRendererProps {
  form: FormInfo;
}

interface ServerErrorState {
  title: string;
  message: string;
  details?: string;
}

function isLongDescription(form: FormInfo): boolean {
  return form.fields.some((field) => (field.description ?? '').length > 140);
}

export function FormRenderer({ form }: FormRendererProps) {
  const { status } = useConnection();
  const session = useSessionMeta(form.sessionID);
  const [answers, setAnswers] = useState<FormAnswers>(() => initialAnswers(form.fields));
  const [errors, setErrors] = useState<FormErrors>({});
  const [customOpen, setCustomOpen] = useState<Record<string, boolean>>({});
  const [customOptions, setCustomOptions] = useState<Record<string, string[]>>({});
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<ServerErrorState | null>(null);
  const [dismissOpen, setDismissOpen] = useState(false);
  const [dismissing, setDismissing] = useState(false);
  const [dismissError, setDismissError] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();

  const presentation = useMemo<'sheet' | 'dialog'>(
    () => (form.fields.length <= 4 && !isLongDescription(form) ? 'sheet' : 'dialog'),
    [form],
  );
  const unavailable = status === 'offline' || status === 'unauthorized';
  const dirty = hasAnswers(form.fields, answers);

  useModal({
    open: presentation === 'dialog',
    onClose: () => {
      if (!submitting) requestClose();
    },
    panelRef,
    dismissible: !submitting,
  });

  function requestClose(): void {
    if (submitting) return;
    if (dirty) setDismissOpen(true);
    else closeApprovalSheet();
  }

  const updateAnswer = (key: string) => (value: FormAnswerValue | undefined) => {
    setAnswers((previous) => ({ ...previous, [key]: value }));
    setErrors((previous) => {
      if (!previous[key]) return previous;
      const next = { ...previous };
      delete next[key];
      return next;
    });
  };

  async function submit(): Promise<void> {
    setServerError(null);
    const nextErrors = validateForm(form.fields, answers);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      const first = form.fields.find((field) => nextErrors[field.key]);
      if (first) {
        document.getElementById(`form-input-${first.key}`)?.focus();
      }
      return;
    }
    setSubmitting(true);
    try {
      await answerForm(form, buildAnswerPayload(form.fields, answers));
      toast({ message: 'Answers sent', tone: 'success' });
      closeApprovalSheet();
    } catch (caught) {
      if (isAlreadyHandledError(caught)) {
        toast({ message: 'Already answered elsewhere.' });
        closeApprovalSheet();
        void refreshApprovals();
        return;
      }
      const app = toAppError(caught);
      const invalidAnswers = app.status === 400;
      setServerError({
        title: invalidAnswers
          ? 'The server rejected these answers. Check the highlighted fields.'
          : 'Couldn’t send your answers.',
        message: invalidAnswers
          ? 'Adjust the highlighted fields and try again.'
          : app.message,
        details: invalidAnswers
          ? [app.message, app.details].filter(Boolean).join('\n')
          : app.details,
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function dismiss(): Promise<void> {
    setDismissing(true);
    setDismissError(null);
    try {
      await cancelForm(form);
      toast({ message: 'Request dismissed' });
      setDismissOpen(false);
      closeApprovalSheet();
    } catch (caught) {
      if (isAlreadyHandledError(caught)) {
        toast({ message: 'Already handled elsewhere.' });
        setDismissOpen(false);
        closeApprovalSheet();
        void refreshApprovals();
        return;
      }
      setDismissError(toAppError(caught).message);
    } finally {
      setDismissing(false);
    }
  }

  const originLine =
    form.sessionID === 'global'
      ? 'Asked by an MCP server'
      : `Asked by the agent in this session${
          sessionLabel(session) ? ` · ${sessionLabel(session)}` : ''
        }`;

  const header = (withTitle: boolean) => (
    <header className={styles.formHeader}>
      <Mark icon="listChecks" tone="accent" size="sm" />
      <div className={styles.formHeaderText}>
        {withTitle && (
          <h2 className={styles.sheetTitle} data-testid="form-title">
            {form.title}
          </h2>
        )}
        <span className={styles.sheetContext}>{originLine}</span>
      </div>
    </header>
  );

  const fieldNodes = form.fields.map((field) => {
    if (field.hidden) return null;
    const active = isFieldActive(field, answers);
    return (
      <div
        key={field.key}
        className={cn(styles.fieldSlot, !active && styles.fieldSlotInactive)}
        aria-hidden={!active || undefined}
        inert={!active || undefined}
        data-testid={`form-field-${field.key}`}
      >
        <div className={styles.fieldSlotInner}>
          <FormFieldControl
            field={field}
            value={answers[field.key]}
            error={errors[field.key]}
            disabled={submitting}
            customOpen={Boolean(customOpen[field.key])}
            onCustomOpen={(open) =>
              setCustomOpen((previous) => ({ ...previous, [field.key]: open }))
            }
            customOptions={customOptions[field.key] ?? []}
            onAddCustomOption={(option) =>
              setCustomOptions((previous) => ({
                ...previous,
                [field.key]: [...(previous[field.key] ?? []), option],
              }))
            }
            onChange={updateAnswer(field.key)}
          />
        </div>
      </div>
    );
  });

  const applyBar = (
    <div className={styles.formApplyBar} data-testid="form-apply-bar">
      {serverError && (
        <Notice
          tone="attention"
          title={serverError.title}
          message={serverError.message}
          details={serverError.details}
          data-testid="form-error-banner"
        />
      )}
      {unavailable && (
        <p className={styles.disabledHint}>
          <Icon name="wifiOff" size="inline" />
          Connect to the server to answer.
        </p>
      )}
      <Button
        variant="primary"
        size="lg"
        fullWidth
        loading={submitting}
        disabled={unavailable}
        data-testid="form-submit"
        onClick={() => void submit()}
      >
        {submitting ? 'Sending…' : 'Send answers'}
      </Button>
      <Button
        variant="ghost"
        size="lg"
        fullWidth
        disabled={submitting || unavailable}
        data-testid="form-cancel"
        onClick={requestClose}
      >
        Dismiss
      </Button>
    </div>
  );

  const dismissDialog: ReactNode = (
    <Dialog
      open={dismissOpen}
      onClose={dismissing ? () => undefined : () => setDismissOpen(false)}
      dismissible={!dismissing}
      title="Dismiss this request?"
      description="The agent continues without your answers."
      footer={
        <>
          <Button
            variant="ghost"
            onClick={() => setDismissOpen(false)}
            disabled={dismissing}
          >
            Cancel
          </Button>
          <Button
            variant="attention"
            onClick={() => void dismiss()}
            loading={dismissing}
          >
            Dismiss
          </Button>
        </>
      }
    >
      {dismissError && <Notice tone="attention" message={dismissError} />}
    </Dialog>
  );

  if (presentation === 'sheet') {
    return (
      <>
        <Sheet
          open
          onClose={requestClose}
          dismissible={!submitting}
          showClose={!submitting}
          aria-label={form.title}
          data-testid="form-sheet"
          className={styles.formSheet}
          footerClassName={styles.sheetFooterFlush}
          footer={applyBar}
        >
          <div className={styles.formBody}>
            {header(true)}
            {fieldNodes}
          </div>
        </Sheet>
        {dismissDialog}
      </>
    );
  }

  return createPortal(
    <div className={styles.fullScreenScrim}>
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={styles.fullScreen}
        data-testid="form-dialog"
      >
        <header className={styles.fullScreenBar}>
          <IconButton
            icon="close"
            aria-label="Close"
            onClick={requestClose}
            disabled={submitting}
          />
          <h2 id={titleId} className={styles.fullScreenTitle} data-testid="form-title">
            {form.title}
          </h2>
        </header>
        <div className={styles.fullScreenBody}>
          {header(false)}
          {fieldNodes}
        </div>
        <div className={styles.fullScreenFooter}>{applyBar}</div>
      </div>
      {dismissDialog}
    </div>,
    document.body,
  );
}
