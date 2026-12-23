import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../../../shared/api/api';
import { getEventSessionId, useServerEvents } from '../../../shared/api/events';
import { parseFileDiff, summarizeDiffs } from '../../../shared/api/diff';
import { toAppError, type AppError } from '../../../shared/api/errors';
import type { FileDiff, SessionInfo } from '../../../shared/api/types';
import { useConnection } from '../../../shared/state/connection';
import { toast } from '../../../shared/state/toast';
import { basename } from '../../../shared/utils/basename';
import { cn } from '../../../shared/utils/cn';
import {
  Button,
  EmptyState,
  IconButton,
  ListRow,
  Notice,
  Screen,
  SectionLabel,
  Sheet,
  Skeleton,
  Switch,
  TopBar,
} from '../../../shared/ui';
import { cacheSession } from '../lib/sessionMeta';
import { useWideLayout } from '../lib/useWideLayout';
import {
  composeReviewPrompt,
  createReviewComment,
  readDiffMode,
  readGuidedMode,
  readReviewComments,
  readViewedFiles,
  writeAskAboutFileDraft,
  writeDiffMode,
  writeGuidedMode,
  writeReviewComments,
  writeViewedFiles,
  type ReviewComment,
  type ReviewDiffMode,
} from '../lib/reviewStorage';
import { DiffViewer, type CommentTarget } from './DiffViewer';
import { ReviewFileHeader, statusLabel, statusLetter } from './ReviewFileHeader';
import { ReviewToolbar } from './ReviewToolbar';
import styles from '../styles/review.module.css';

const STATUS_ORDER = ['added', 'modified', 'deleted'] as const;

function scrollBehavior(): ScrollBehavior {
  try {
    const reduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    return reduced ? 'auto' : 'smooth';
  } catch {
    return 'auto';
  }
}

export function ReviewScreen() {
  const { sessionId = '' } = useParams<{ sessionId: string }>();
  const navigate = useNavigate();
  const wide = useWideLayout();
  const { status } = useConnection();

  const [session, setSession] = useState<SessionInfo | null>(null);
  const [files, setFiles] = useState<FileDiff[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [unavailable, setUnavailable] = useState<AppError | null>(null);
  const [updatedNotice, setUpdatedNotice] = useState(false);

  const [guided, setGuided] = useState(() => readGuidedMode(sessionId));
  const [diffMode, setDiffModeState] = useState<ReviewDiffMode>(() => readDiffMode(sessionId));
  const [viewed, setViewed] = useState<Record<string, boolean>>(() => readViewedFiles(sessionId));
  const [comments, setComments] = useState<ReviewComment[]>(() => readReviewComments(sessionId));

  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [expandedFiles, setExpandedFiles] = useState<Set<string>>(new Set());
  const [filePickerOpen, setFilePickerOpen] = useState(false);
  const [selectedTarget, setSelectedTarget] = useState<CommentTarget | null>(null);
  const [composerTarget, setComposerTarget] = useState<CommentTarget | null>(null);
  const [commentText, setCommentText] = useState('');
  const [hunkIndex, setHunkIndex] = useState(0);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  const filesRef = useRef(files);
  filesRef.current = files;
  const commentsRef = useRef(comments);
  commentsRef.current = comments;

  useEffect(() => {
    setGuided(readGuidedMode(sessionId));
    setDiffModeState(readDiffMode(sessionId));
    setViewed(readViewedFiles(sessionId));
    setComments(readReviewComments(sessionId));
    setFiles([]);
    setSession(null);
    setError(null);
    setUnavailable(null);
    setSelectedFile(null);
    setExpandedFiles(new Set());
    setSelectedTarget(null);
    setComposerTarget(null);
    setCommentText('');
    setHunkIndex(0);
    setSendError(null);
    setUpdatedNotice(false);
  }, [sessionId]);

  const load = useCallback(
    async (silent = false) => {
      if (!sessionId) return;
      if (silent) setRefreshing(true);
      else setLoading(true);
      setError(null);
      setUnavailable(null);
      const [sessionResult, diffResult] = await Promise.allSettled([
        api.getSession(sessionId),
        api.getSessionDiff(sessionId),
      ]);
      if (sessionResult.status === 'fulfilled') {
        setSession(sessionResult.value);
        cacheSession(sessionResult.value);
      }
      if (diffResult.status === 'fulfilled') {
        const next = diffResult.value;
        const signature = (list: FileDiff[]) =>
          JSON.stringify(list.map((item) => [item.file, item.status, item.patch, item.additions, item.deletions]));
        if (
          silent &&
          signature(filesRef.current) !== signature(next) &&
          commentsRef.current.length > 0
        ) {
          setUpdatedNotice(true);
        }
        setFiles(next);
      } else {
        const app = toAppError(diffResult.reason);
        if (app.status === 404 || app.status === 409) setUnavailable(app);
        else setError(app);
      }
      setLoading(false);
      setRefreshing(false);
    },
    [sessionId],
  );

  useEffect(() => {
    void load(false);
  }, [load]);

  useServerEvents(
    (event) => {
      if (event.type === 'session.execution.succeeded' && getEventSessionId(event) === sessionId) {
        void load(true);
      }
    },
    [sessionId, load],
  );

  useEffect(() => {
    if (!updatedNotice) return;
    const timer = setTimeout(() => setUpdatedNotice(false), 4000);
    return () => clearTimeout(timer);
  }, [updatedNotice]);

  const parsed = useMemo(() => files.map(parseFileDiff), [files]);
  const summary = useMemo(() => summarizeDiffs(parsed), [parsed]);
  const viewedCount = parsed.filter((file) => viewed[file.file]).length;
  const draftComments = comments.filter((comment) => comment.state === 'draft');
  const offline = status === 'offline' || status === 'unauthorized';

  useEffect(() => {
    if (!parsed.length) {
      setSelectedFile(null);
      return;
    }
    setSelectedFile((previous) =>
      previous && parsed.some((file) => file.file === previous) ? previous : parsed[0].file,
    );
  }, [parsed]);

  useEffect(() => {
    setHunkIndex(0);
  }, [selectedFile]);

  const selected = parsed.find((file) => file.file === selectedFile) ?? null;
  const hunkCount = selected?.hunks.length ?? 0;

  const commitComments = (next: ReviewComment[]) => {
    setComments(next);
    writeReviewComments(sessionId, next);
  };

  const changeGuided = (next: boolean) => {
    setGuided(next);
    writeGuidedMode(sessionId, next);
  };

  const changeDiffMode = (next: ReviewDiffMode) => {
    setDiffModeState(next);
    writeDiffMode(sessionId, next);
  };

  const toggleViewed = (file: string) => {
    const next = { ...viewed };
    if (next[file]) delete next[file];
    else next[file] = true;
    setViewed(next);
    writeViewedFiles(sessionId, next);
  };

  const scrollToHunk = (index: number) => {
    if (!selected) return;
    const clamped = Math.max(0, Math.min(index, hunkCount - 1));
    setHunkIndex(clamped);
    document
      .getElementById(`review-hunk-${selected.file}-${clamped}`)
      ?.scrollIntoView({ block: 'start', behavior: scrollBehavior() });
  };

  const openComposer = (target: CommentTarget) => {
    setComposerTarget(target);
    setSelectedTarget(target);
    setCommentText('');
  };

  const openComposerForSelection = () => {
    if (selectedTarget) {
      openComposer(selectedTarget);
      return;
    }
    if (selected) {
      openComposer({ file: selected.file, line: null, side: 'context', excerpt: '' });
    }
  };

  const saveComment = () => {
    if (!composerTarget || !commentText.trim()) return;
    commitComments([...comments, createReviewComment({ ...composerTarget, text: commentText })]);
    setComposerTarget(null);
    setCommentText('');
    setSelectedTarget(null);
  };

  const toggleResolve = (id: string) => {
    commitComments(
      comments.map((comment) =>
        comment.id === id
          ? { ...comment, state: comment.state === 'resolved' ? 'draft' : 'resolved' }
          : comment,
      ),
    );
  };

  const deleteComment = (id: string) => {
    commitComments(comments.filter((comment) => comment.id !== id));
  };

  const sendComments = async () => {
    if (!draftComments.length || offline) return;
    setSending(true);
    setSendError(null);
    const ids = new Set(draftComments.map((comment) => comment.id));
    try {
      await api.sendPrompt(sessionId, {
        text: composeReviewPrompt(draftComments),
        delivery: 'steer',
      });
      commitComments(
        comments.map((comment) =>
          ids.has(comment.id) ? { ...comment, state: 'sent' as const } : comment,
        ),
      );
      toast({
        message: `Sent ${ids.size} comment${ids.size === 1 ? '' : 's'}`,
        tone: 'success',
      });
      navigate(`/session/${sessionId}`);
    } catch (caught) {
      setSendError(toAppError(caught).message);
    } finally {
      setSending(false);
    }
  };

  const askAboutFile = (file: string) => {
    writeAskAboutFileDraft(sessionId, file);
    navigate(`/session/${sessionId}`, { state: { focusComposer: true } });
  };

  const renderComments = (file: string) => {
    const list = comments.filter((comment) => comment.file === file);
    return (
      <div className={styles.comments} data-testid="review-comments">
        {list.length === 0 ? (
          <span className={styles.mutedText}>No comments on this file yet.</span>
        ) : (
          list.map((comment) => (
            <div
              key={comment.id}
              className={cn(
                styles.commentCard,
                comment.state === 'resolved' && styles.commentResolved,
                comment.state === 'sent' && styles.commentSent,
              )}
            >
              <div className={styles.commentMeta}>
                <span>{comment.line === null ? 'File comment' : `Line ${comment.line}`}</span>
                <span className={styles.commentState}>{comment.state}</span>
              </div>
              {comment.excerpt && <pre className={styles.commentExcerpt}>{comment.excerpt}</pre>}
              <p className={styles.commentText}>{comment.text}</p>
              <div className={styles.commentActions}>
                <Button variant="ghost" size="sm" onClick={() => toggleResolve(comment.id)}>
                  {comment.state === 'resolved' ? 'Unresolve' : 'Resolve'}
                </Button>
                <Button variant="ghost" size="sm" onClick={() => deleteComment(comment.id)}>
                  Delete
                </Button>
              </div>
            </div>
          ))
        )}
      </div>
    );
  };

  const renderViewer = (file: (typeof parsed)[number]) => (
    <>
      <ReviewFileHeader
        file={file}
        viewed={Boolean(viewed[file.file])}
        commentCount={comments.filter((comment) => comment.file === file.file).length}
        disabled={offline}
        onToggleViewed={() => toggleViewed(file.file)}
        onAskAboutFile={() => askAboutFile(file.file)}
        onCommentFile={() =>
          openComposer({ file: file.file, line: null, side: 'context', excerpt: '' })
        }
      />
      <ReviewToolbar
        file={file}
        mode={diffMode}
        hunkIndex={hunkIndex}
        hunkCount={file.hunks.length}
        onModeChange={changeDiffMode}
        onHunkPrev={() => scrollToHunk(hunkIndex - 1)}
        onHunkNext={() => scrollToHunk(hunkIndex + 1)}
        onCommentAdd={openComposerForSelection}
        disabled={offline}
      />
      <DiffViewer
        file={file}
        mode={diffMode}
        selectedTarget={selectedTarget}
        composerTarget={composerTarget}
        commentText={commentText}
        onCommentTextChange={setCommentText}
        onSelectLine={setSelectedTarget}
        onSaveComment={saveComment}
        onCancelComment={() => {
          setComposerTarget(null);
          setCommentText('');
        }}
      />
      {renderComments(file.file)}
    </>
  );

  const grouped = STATUS_ORDER.map((statusKey) => ({
    status: statusKey,
    files: parsed.filter((file) => file.status === statusKey),
  })).filter((group) => group.files.length > 0);
  const otherFiles = parsed.filter(
    (file) => !STATUS_ORDER.includes(file.status as (typeof STATUS_ORDER)[number]),
  );

  return (
    <Screen
      width="review"
      scroll={false}
      innerClassName={styles.reviewInner}
      data-testid="review-screen"
    >
      <TopBar
        title="Changes"
        onBack={() => navigate(`/session/${sessionId}`)}
        trailing={
          <IconButton
            icon="refresh"
            aria-label="Refresh changes"
            loading={refreshing}
            onClick={() => void load(true)}
          />
        }
      />
      <div className={styles.reviewSubtitle}>
        <span className={styles.subtitleTitle}>{session?.title?.trim() || 'Conversation'}</span>
        {session?.location?.directory && (
          <span className={styles.subtitleMeta}>{basename(session.location.directory)}</span>
        )}
      </div>

      <div className={styles.reviewScroll}>
        {loading && parsed.length === 0 ? (
          <div className={styles.reviewSkeleton}>
            <Skeleton height="var(--size-row-one)" />
            <Skeleton rows={3} height="var(--size-skeleton-row)" />
          </div>
        ) : unavailable ? (
          <div className={styles.unavailableBlock}>
            <EmptyState
              icon="fileDiff"
              title="Changes aren’t available for this conversation."
              body={unavailable.message}
            />
            {unavailable.details && (
              <Notice tone="info" title="Details" details={unavailable.details} />
            )}
            <div className={styles.emptyActions}>
              <Button variant="secondary" onClick={() => navigate(`/session/${sessionId}`)}>
                Back to conversation
              </Button>
              <Button variant="ghost" onClick={() => void load(false)}>
                Retry
              </Button>
            </div>
          </div>
        ) : error && parsed.length === 0 ? (
          <div className={styles.reviewNotice}>
            <Notice
              tone="attention"
              title="Couldn’t load changes."
              message={error.message}
              details={error.details}
              action={
                <Button size="sm" variant="secondary" onClick={() => void load(false)}>
                  Retry
                </Button>
              }
            />
          </div>
        ) : parsed.length === 0 ? (
          <EmptyState
            icon="fileDiff"
            title="No changes yet"
            body="Changes made in this conversation will appear here."
            action={
              <div className={styles.emptyActions}>
                <Button variant="secondary" onClick={() => navigate(`/session/${sessionId}`)}>
                  Back to conversation
                </Button>
                <Button variant="ghost" onClick={() => void load(false)}>
                  Refresh
                </Button>
              </div>
            }
          />
        ) : (
          <>
            <div className={styles.summaryBar} data-testid="review-summary">
              <div className={styles.summaryMain}>
                <span className={styles.summaryTitle}>
                  {summary.files} {summary.files === 1 ? 'changed file' : 'changed files'}
                </span>
                <span className={styles.summaryStats}>
                  <span className={styles.addedText}>+{summary.additions}</span>
                  <span className={styles.removedText}>−{summary.deletions}</span>
                </span>
                <span className={styles.summaryViewed}>
                  {viewedCount} of {parsed.length} viewed
                </span>
                {draftComments.length > 0 && (
                  <span className={styles.summaryViewed}>
                    {draftComments.length} comment{draftComments.length === 1 ? '' : 's'}
                  </span>
                )}
                {updatedNotice && <span className={styles.updatedNotice}>Changes updated</span>}
              </div>
              <Switch
                checked={guided}
                onChange={changeGuided}
                label="Guided"
                data-testid="review-guided-toggle"
              />
            </div>

            {error && (
              <div className={styles.reviewNotice}>
                <Notice
                  tone="attention"
                  title="Couldn’t refresh changes."
                  message={error.message}
                  details={error.details}
                  action={
                    <Button size="sm" variant="secondary" onClick={() => void load(true)}>
                      Retry
                    </Button>
                  }
                />
              </div>
            )}

            {offline && (
              <p className={styles.offlineLine}>
                Review stays readable offline; sending comments is disabled until reconnect.
              </p>
            )}

            {guided ? (
              <div className={styles.guidedList} data-testid="review-file-list">
                {[...grouped, ...(otherFiles.length ? [{ status: 'other', files: otherFiles }] : [])].map(
                  (group) => (
                    <section key={group.status} className={styles.guidedSection}>
                      <SectionLabel trailing={<span>{group.files.length}</span>}>
                        {group.status === 'other' ? 'Changed files' : statusLabel(group.status)}
                      </SectionLabel>
                      {group.files.map((file) => {
                        const expanded = expandedFiles.has(file.file);
                        const commentCount = comments.filter(
                          (comment) => comment.file === file.file && comment.state !== 'sent',
                        ).length;
                        return (
                          <div
                            key={file.file}
                            className={styles.guidedCard}
                            data-testid={`review-file-row-${file.file}`}
                          >
                            <div className={styles.guidedHeader}>
                              <button
                                type="button"
                                className={styles.guidedTitleButton}
                                aria-expanded={expanded}
                                onClick={() =>
                                  setExpandedFiles((previous) => {
                                    const next = new Set(previous);
                                    if (next.has(file.file)) next.delete(file.file);
                                    else next.add(file.file);
                                    return next;
                                  })
                                }
                              >
                                <span
                                  className={styles.statusBadge}
                                  data-status={file.status}
                                  aria-hidden="true"
                                >
                                  {statusLetter(file.status)}
                                </span>
                                <span className={styles.filePath} title={file.file}>
                                  {file.file}
                                </span>
                                <span className={styles.fileStats}>
                                  <span className={styles.addedText}>+{file.additions}</span>
                                  <span className={styles.removedText}>−{file.deletions}</span>
                                </span>
                              </button>
                              <div className={styles.guidedActions}>
                                {commentCount > 0 && (
                                  <span className={styles.commentCount}>{commentCount}</span>
                                )}
                                <Button
                                  variant={viewed[file.file] ? 'tonal' : 'ghost'}
                                  size="sm"
                                  leadingIcon={viewed[file.file] ? 'check' : undefined}
                                  data-testid="review-viewed-toggle"
                                  onClick={() => toggleViewed(file.file)}
                                >
                                  {viewed[file.file] ? 'Viewed' : 'Mark viewed'}
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  data-testid="review-ask-file"
                                  onClick={() => askAboutFile(file.file)}
                                  disabled={offline}
                                >
                                  Ask about file
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  leadingIcon="comment"
                                  onClick={() => {
                                    setExpandedFiles((previous) => new Set(previous).add(file.file));
                                    openComposer({
                                      file: file.file,
                                      line: null,
                                      side: 'context',
                                      excerpt: '',
                                    });
                                  }}
                                  disabled={offline}
                                >
                                  Comment
                                </Button>
                              </div>
                            </div>

                            {!expanded && (
                              <div className={styles.hunkPreview}>
                                {file.hunks.length === 0 ? (
                                  <span className={styles.mutedText}>No textual diff</span>
                                ) : (
                                  file.hunks.map((hunk, index) => (
                                    <div key={index} className={styles.previewHunk}>
                                      <div className={styles.hunkHeader}>{hunk.header}</div>
                                      {hunk.lines.slice(0, 3).map((line, lineIndex) => (
                                        <div
                                          key={lineIndex}
                                          className={cn(
                                            styles.previewLine,
                                            line.kind === 'addition'
                                              ? styles.lineAddition
                                              : line.kind === 'deletion'
                                                ? styles.lineDeletion
                                                : styles.lineContext,
                                          )}
                                        >
                                          <span className={styles.lineNoOld}>{line.oldNo ?? ''}</span>
                                          <span className={styles.lineNoNew}>{line.newNo ?? ''}</span>
                                          <span className={styles.lineGutter} aria-hidden="true">
                                            {line.kind === 'addition'
                                              ? '+'
                                              : line.kind === 'deletion'
                                                ? '−'
                                                : ' '}
                                          </span>
                                          <span className={styles.lineText}>{line.text || ' '}</span>
                                        </div>
                                      ))}
                                    </div>
                                  ))
                                )}
                              </div>
                            )}

                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                setExpandedFiles((previous) => {
                                  const next = new Set(previous);
                                  if (next.has(file.file)) next.delete(file.file);
                                  else next.add(file.file);
                                  return next;
                                })
                              }
                            >
                              {expanded ? 'Hide full diff' : 'Show full diff'}
                            </Button>

                            {expanded && (
                              <div className={styles.guidedExpanded}>{renderViewer(file)}</div>
                            )}
                          </div>
                        );
                      })}
                    </section>
                  ),
                )}
              </div>
            ) : wide ? (
              <div className={styles.twoPane}>
                <aside className={styles.sidebar} data-testid="review-file-list">
                  {parsed.map((file) => {
                    const commentCount = comments.filter(
                      (comment) => comment.file === file.file && comment.state !== 'sent',
                    ).length;
                    return (
                      <button
                        key={file.file}
                        type="button"
                        title={file.file}
                        className={cn(
                          styles.sidebarRow,
                          file.file === selectedFile && styles.sidebarRowSelected,
                        )}
                        data-testid={`review-file-row-${file.file}`}
                        onClick={() => setSelectedFile(file.file)}
                      >
                        <span className={styles.statusBadge} data-status={file.status} aria-hidden="true">
                          {statusLetter(file.status)}
                        </span>
                        <span className={styles.sidebarPath}>{file.file}</span>
                        <span className={styles.fileStats}>
                          <span className={styles.addedText}>+{file.additions}</span>
                          <span className={styles.removedText}>−{file.deletions}</span>
                        </span>
                        {viewed[file.file] && <span className={styles.viewedMark}>Viewed</span>}
                        {commentCount > 0 && <span className={styles.commentCount}>{commentCount}</span>}
                      </button>
                    );
                  })}
                </aside>
                <div className={styles.diffPane}>{selected ? renderViewer(selected) : null}</div>
              </div>
            ) : (
              <div className={styles.narrowPane}>
                <Button
                  variant="secondary"
                  fullWidth
                  leadingIcon="file"
                  onClick={() => setFilePickerOpen(true)}
                >
                  Files ({parsed.length})
                </Button>
                {selected ? renderViewer(selected) : null}
              </div>
            )}
          </>
        )}
      </div>

      {(draftComments.length > 0 || sendError) && (
        <footer className={styles.reviewFooter}>
          {sendError && (
            <Notice
              tone="attention"
              title="Couldn’t send comments."
              message={sendError}
              action={
                <Button size="sm" variant="secondary" onClick={() => void sendComments()}>
                  Retry
                </Button>
              }
            />
          )}
          <div className={styles.footerActions}>
            <Button
              variant="secondary"
              data-testid="review-done"
              onClick={() => navigate(`/session/${sessionId}`)}
            >
              Done
            </Button>
            <Button
              variant="primary"
              data-testid="review-send-comments"
              loading={sending}
              disabled={offline || draftComments.length === 0}
              onClick={() => void sendComments()}
            >
              Send {draftComments.length} comment{draftComments.length === 1 ? '' : 's'}
            </Button>
          </div>
        </footer>
      )}

      <Sheet
        open={filePickerOpen}
        onClose={() => setFilePickerOpen(false)}
        title={`Files (${parsed.length})`}
        data-testid="review-file-picker"
      >
        <div className={styles.pickerList}>
          {parsed.map((file) => (
            <ListRow
              key={file.file}
              title={file.file}
              supporting={`${statusLabel(file.status)} · +${file.additions} −${file.deletions}`}
              leading={
                <span className={styles.statusBadge} data-status={file.status} aria-hidden="true">
                  {statusLetter(file.status)}
                </span>
              }
              selected={file.file === selectedFile}
              data-testid={`review-file-row-${file.file}`}
              onClick={() => {
                setSelectedFile(file.file);
                setFilePickerOpen(false);
              }}
            />
          ))}
        </div>
      </Sheet>
    </Screen>
  );
}
