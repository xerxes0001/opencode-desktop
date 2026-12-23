import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../shared/api';
import { errorDetails, toAppError } from '../../shared/api/errors';
import type { ProjectInfo, PromptFileAttachment } from '../../shared/api/types';
import { useApprovalsStore } from '../../shared/state/approvals';
import { useConnection } from '../../shared/state/connection';
import {
  draftStorageNotice,
  type DraftStorageFailure,
} from '../../shared/state/drafts';
import { openModelPicker } from '../../shared/state/modelPicker';
import { useSettings } from '../../shared/state/settings';
import { STORAGE_KEYS, storage } from '../../shared/state/storage';
import { toast } from '../../shared/state/toast';
import {
  Button,
  Composer,
  type ComposerAttachment,
  EmptyState,
  Icon,
  Mark,
  Notice,
  Screen,
  Sheet,
  Skeleton,
  TopBar,
} from '../../shared/ui';
import { projectDisplayName } from '../../shared/utils/basename';
import { variantLabel } from '../../shared/utils/format';
import { newId } from '../../shared/utils/id';
import styles from './group-a.module.css';
import {
  clearNewDraft,
  loadNewDraft,
  saveNewDraft,
  transferNewDraftToSession,
  useBack,
} from './utils';

interface DraftAttachment extends PromptFileAttachment {
  id: string;
}

function stripAttachment(a: DraftAttachment): PromptFileAttachment {
  const file: PromptFileAttachment = { uri: a.uri };
  if (a.name) file.name = a.name;
  if (a.description) file.description = a.description;
  if (a.mention) file.mention = a.mention;
  return file;
}

export function NewConversationScreen() {
  const navigate = useNavigate();
  const goBack = useBack('/home');
  const settings = useSettings();
  const conn = useConnection();
  const approvals = useApprovalsStore();

  const [projects, setProjects] = useState<ProjectInfo[]>([]);
  const [selected, setSelected] = useState<ProjectInfo | null>(null);
  const [projectsLoading, setProjectsLoading] = useState(true);
  const [projectsError, setProjectsError] = useState<{ message: string; details?: string } | null>(null);
  const [projectSheetOpen, setProjectSheetOpen] = useState(false);

  const [initialDraft] = useState(() => loadNewDraft());
  const [draft, setDraft] = useState(initialDraft.text);
  const [attachments, setAttachments] = useState<DraftAttachment[]>(() =>
    initialDraft.files.map((f) => ({ ...f, id: newId('att') })),
  );
  const [draftStorageError, setDraftStorageError] = useState<DraftStorageFailure | null>(null);
  const [sending, setSending] = useState(false);
  const [createError, setCreateError] = useState<{ message: string; details?: string } | null>(null);
  const [validAgent, setValidAgent] = useState<string | undefined>(settings.defaultAgent ?? undefined);
  const sendingRef = useRef(false);

  // Persist draft (text + attachments) under draft:new.
  useEffect(() => {
    const result = saveNewDraft({ text: draft, files: attachments.map(stripAttachment) });
    setDraftStorageError(result.ok ? null : result);
  }, [draft, attachments]);

  // Validate a stored default agent against the server list when one is set.
  useEffect(() => {
    const wanted = settings.defaultAgent;
    setValidAgent(wanted ?? undefined);
    if (!wanted || !conn.profile) return undefined;
    let cancelled = false;
    void api
      .listAgents()
      .then((agents) => {
        if (cancelled) return;
        if (agents.length > 0 && !agents.some((a) => a.id === wanted)) {
          setValidAgent(undefined);
        }
      })
      .catch(() => {
        if (!cancelled) setValidAgent(wanted);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.defaultAgent, conn.profile?.id]);

  const loadProjects = useCallback(async () => {
    setProjectsLoading(true);
    setProjectsError(null);
    try {
      const list = await api.listProjects();
      const valid = (Array.isArray(list) ? list : []).filter(
        (p) => typeof p?.canonical === 'string' && p.canonical.trim().length > 0,
      );
      setProjects(valid);
      setSelected((prev) => {
        if (prev && valid.some((p) => p.canonical === prev.canonical)) return prev;
        let last: string | null = null;
        try {
          last = storage.getItem(STORAGE_KEYS.lastProject);
        } catch {
          last = null;
        }
        if (last) {
          const found = valid.find((p) => p.canonical === last);
          if (found) return found;
        }
        return valid[0] ?? null;
      });
      if (valid.length === 0) {
        setProjectsError({ message: 'No projects found on this server.' });
      }
    } catch (err) {
      setProjects([]);
      setSelected(null);
      setProjectsError({
        message: 'Couldn’t load projects.',
        details: errorDetails(err),
      });
    } finally {
      setProjectsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProjects();
    void approvals.refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conn.profile?.id]);

  const composerAttachments: ComposerAttachment[] = attachments.map((a) => ({
    id: a.id,
    name: a.name ?? 'Attachment',
    icon: 'file',
    onRemove: () => setAttachments((prev) => prev.filter((x) => x.id !== a.id)),
  }));

  const handleAddFiles = (files: PromptFileAttachment[]) => {
    setAttachments((prev) => [
      ...prev,
      ...files.map((f) => ({ ...f, id: newId('att') })),
    ]);
  };

  const modelLabel = settings.defaultModel
    ? `${settings.defaultModel.id}${settings.defaultModel.variant ? ` · ${variantLabel(settings.defaultModel.variant)}` : ''}`
    : 'Server default';

  const pendingCount = Object.keys(approvals.permissions).length + Object.keys(approvals.forms).length;
  const offlineOrUnauth = conn.status === 'offline' || conn.status === 'unauthorized';
  const canSend = Boolean(selected) && !projectsLoading && !offlineOrUnauth;

  const hint = projectsLoading
    ? 'Loading projects…'
    : !selected
      ? 'Choose a project to start a conversation.'
      : offlineOrUnauth
        ? 'Your draft is kept. Reconnect to send.'
        : undefined;

  const handleSelectProject = (project: ProjectInfo) => {
    setSelected(project);
    setProjectSheetOpen(false);
    setCreateError(null);
    try {
      if (project.canonical) storage.setItem(STORAGE_KEYS.lastProject, project.canonical);
    } catch {
      // selection still applies for this visit
    }
  };

  const handleSend = async () => {
    if (sendingRef.current) return;
    const text = draft;
    if (!text.trim() && attachments.length === 0) return;
    if (!selected?.canonical) {
      setCreateError({ message: 'Choose a project to start a conversation.' });
      return;
    }
    sendingRef.current = true;
    setSending(true);
    setCreateError(null);

    let sessionId: string;
    try {
      const created = await api.createSession({
        location: { directory: selected.canonical },
        agent: validAgent || undefined,
        model: settings.defaultModel ?? undefined,
      });
      sessionId = created.id;
    } catch (err) {
      setCreateError({ message: toAppError(err).message, details: errorDetails(err) });
      sendingRef.current = false;
      setSending(false);
      return;
    }

    try {
      await api.sendPrompt(sessionId, {
        text,
        files: attachments.length ? attachments.map(stripAttachment) : undefined,
        delivery: 'steer',
      });
    } catch {
      sendingRef.current = false;
      setSending(false);
      const transfer = transferNewDraftToSession(sessionId, {
        text,
        files: attachments.map(stripAttachment),
      });
      toast({
        message: 'Conversation started, but the message wasn’t sent.',
        tone: 'attention',
      });
      navigate(`/session/${encodeURIComponent(sessionId)}`, {
        replace: true,
        state: {
          promptError: 'Conversation started, but the message wasn’t sent.',
          pendingDraft: transfer.result.ok ? undefined : transfer.draft,
          draftStorageError: transfer.result.ok ? undefined : transfer.result,
        },
      });
      return;
    }

    clearNewDraft();
    setDraft('');
    setAttachments([]);
    navigate(`/session/${encodeURIComponent(sessionId)}`, { replace: true });
  };

  const handleApprovals = () => {
    if (pendingCount > 0) {
      navigate('/requests');
      return;
    }
    toast({
      message:
        'OpenCode asks before running sensitive tools. You can answer requests here or on the Requests page.',
      tone: 'info',
    });
  };

  return (
    <Screen width="reading" scroll={false}>
      <div className={styles.fillRoot}>
        <TopBar title="New conversation" onBack={goBack} />
        <div className={styles.scrollArea}>
          <div className={styles.stack}>
            <button
              type="button"
              className={styles.projectButton}
              data-testid="new-conversation-project"
              aria-haspopup="dialog"
              aria-expanded={projectSheetOpen}
              onClick={() => setProjectSheetOpen(true)}
            >
              <Mark icon="folder" tone="neutral" size="sm" />
              <span className={styles.rowTexts}>
                <span className={styles.choiceTitle + ' ' + styles.truncate}>
                  {projectsLoading
                    ? 'Loading projects…'
                    : selected
                      ? projectDisplayName(selected)
                      : 'Choose a project'}
                </span>
                {selected?.canonical ? (
                  <span className={styles.monoText + ' ' + styles.truncate}>{selected.canonical}</span>
                ) : (
                  <span className={styles.secondaryText}>Project on this server</span>
                )}
              </span>
              <Icon name="chevronDown" size="sm" />
            </button>

            {!projectsLoading && !selected && projectsError && (
              <Notice
                tone="attention"
                title={projectsError.message}
                details={projectsError.details}
                action={
                  <Button variant="secondary" size="sm" onClick={() => void loadProjects()}>
                    Retry
                  </Button>
                }
              />
            )}

            <div className={styles.heroCenter}>
              <Mark icon="message" tone="accent" />
              <h1 className={`${styles.heroTitle} ${styles.heroTitleFlat}`}>
                What should we work on?
              </h1>
              <p className={styles.secondaryText}>
                Messages go to the selected project on {conn.profile?.name ?? 'this server'}.
              </p>
            </div>
          </div>
        </div>

        <div className={styles.composerDock}>
          {draftStorageError && (
            <Notice
              tone="attention"
              {...draftStorageNotice(draftStorageError)}
              data-testid="new-draft-storage-notice"
            />
          )}
          {createError && (
            <Notice
              tone="attention"
              title="Couldn’t start this conversation."
              message={createError.message}
              details={createError.details}
              action={
                <Button variant="secondary" size="sm" onClick={() => void handleSend()}>
                  Retry
                </Button>
              }
            />
          )}
          <Composer
            value={draft}
            onChange={setDraft}
            onSend={() => void handleSend()}
            placeholder="Ask OpenCode…"
            disabled={sending}
            sending={sending}
            canSend={canSend}
            attachments={composerAttachments}
            onAddFiles={handleAddFiles}
            onApprovals={handleApprovals}
            approvalsCount={pendingCount}
            modelLabel={modelLabel}
            onModelClick={() => openModelPicker({ mode: 'default' })}
            hint={hint}
            inputTestId="new-conversation-composer"
            sendTestId="new-conversation-send"
          />
        </div>
      </div>

      <Sheet
        open={projectSheetOpen}
        onClose={() => setProjectSheetOpen(false)}
        title="Choose a project"
        data-testid="project-sheet"
      >
        {projectsLoading ? (
          <div role="status" aria-label="Loading projects…">
            <Skeleton rows={3} />
          </div>
        ) : projectsError && projects.length === 0 ? (
          <div className={styles.stackTight}>
            <Notice
              tone="attention"
              title={projectsError.message}
              details={projectsError.details}
              action={
                <Button variant="secondary" size="sm" onClick={() => void loadProjects()}>
                  Retry
                </Button>
              }
            />
            {projectsError.message === 'No projects found on this server.' && (
              <EmptyState icon="folder" title="No projects found on this server." />
            )}
          </div>
        ) : projects.length === 0 ? (
          <div className={styles.stackTight}>
            <EmptyState
              icon="folder"
              title="No projects found on this server."
              action={
                <Button variant="secondary" onClick={() => void loadProjects()}>
                  Retry
                </Button>
              }
            />
          </div>
        ) : (
          <div className={styles.stackTight}>
            {projects.map((project) => {
              const isSelected = selected?.canonical === project.canonical;
              return (
                <button
                  key={project.id || project.canonical}
                  type="button"
                  className={styles.projectRow}
                  aria-label={`${projectDisplayName(project)}, ${project.canonical ?? ''}`}
                  aria-checked={isSelected}
                  role="radio"
                  onClick={() => handleSelectProject(project)}
                >
                  <Mark icon="folder" tone={isSelected ? 'accent' : 'neutral'} size="sm" />
                  <span className={styles.rowTexts}>
                    <span className={styles.choiceTitle + ' ' + styles.truncate}>
                      {projectDisplayName(project)}
                    </span>
                    <span className={styles.monoText + ' ' + styles.truncate}>
                      {project.canonical}
                    </span>
                  </span>
                  {isSelected && (
                    <span className={styles.accentIcon} aria-hidden="true">
                      <Icon name="check" size="sm" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </Sheet>
    </Screen>
  );
}
