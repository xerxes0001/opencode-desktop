import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../shared/api/api';
import { errorDetails } from '../../shared/api/errors';
import type { AgentInfo, ModelInfo, ModelRef, SessionInfo } from '../../shared/api/types';
import { useConnection } from '../../shared/state/connection';
import {
  closeModelPicker,
  useModelPicker,
  type ModelPickerMode,
} from '../../shared/state/modelPicker';
import { getSessionRuntimeSnapshot, reloadSession } from '../../shared/state/sessionRuntime';
import { useSettings } from '../../shared/state/settings';
import { Button, Chip, Field, Notice, SectionLabel, Sheet, Skeleton } from '../../shared/ui';
import { cn } from '../../shared/utils/cn';
import {
  agentDescription,
  agentDisplayName,
  groupModels,
  isFreeModel,
  isVisibleModel,
  modelKeyOfInfo,
  modelKeyOfRef,
  modelMatchesQuery,
  modelTooLongForSession,
  normalizedVariant,
  sameModelRef,
  sessionTokenTotal,
  toComparableRef,
  variantIds,
  variantLabel,
  visibleAgents,
} from './helpers';
import styles from './group-d.module.css';

/** Last successfully loaded catalog, kept for instant paint + error-with-cache states. */
interface CatalogCache {
  models: ModelInfo[];
  agents: AgentInfo[];
  defaultModel: ModelInfo | null;
}

let catalogCache: CatalogCache | null = null;

/** Test hook: forget the in-memory catalog cache so the next open cold-loads. */
export function resetModelPickerCatalogCache(): void {
  catalogCache = null;
}

interface PickerProps {
  mode: ModelPickerMode;
  sessionId?: string;
  onApplied?: () => void;
  initialDefaultModel: ModelRef | null;
  initialDefaultAgent: string | null;
}

interface ApplyErrorState {
  title: string;
  details: string;
}

function ModelPickerSheet({ mode, sessionId, onApplied, initialDefaultModel, initialDefaultAgent }: PickerProps) {
  const settings = useSettings();
  const { status } = useConnection();
  const onAppliedRef = useRef(onApplied);
  const mountedRef = useRef(true);
  const draftDirtyRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const runtimeSession = useMemo(
    () => (sessionId ? getSessionRuntimeSnapshot(sessionId).session : null),
    // Snapshot is read once at open (component remounts per open).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sessionId, mode],
  );

  const [models, setModels] = useState<ModelInfo[] | null>(catalogCache?.models ?? null);
  const [agents, setAgents] = useState<AgentInfo[] | null>(catalogCache?.agents ?? null);
  const [serverDefaultModel, setServerDefaultModel] = useState<ModelInfo | null>(
    catalogCache?.defaultModel ?? null,
  );
  const [modelsError, setModelsError] = useState<string | null>(null);
  const [agentsError, setAgentsError] = useState<string | null>(null);
  const [loading, setLoading] = useState(catalogCache === null);
  const [sessionInfo, setSessionInfo] = useState<SessionInfo | null>(runtimeSession);

  const [currentModel, setCurrentModel] = useState<ModelRef | null>(() => {
    if (mode === 'default') return initialDefaultModel;
    return runtimeSession?.model ?? null;
  });
  const [currentAgent, setCurrentAgent] = useState<string | null>(() => {
    if (mode === 'default') return initialDefaultAgent;
    return runtimeSession?.agent ?? null;
  });
  const [draftRef, setDraftRef] = useState<ModelRef | null>(() => {
    if (mode === 'default') {
      return initialDefaultModel ? { id: initialDefaultModel.id, providerID: initialDefaultModel.providerID } : null;
    }
    const current = runtimeSession?.model;
    return current ? { id: current.id, providerID: current.providerID } : null;
  });
  const [draftVariant, setDraftVariant] = useState<string>(() => {
    if (mode === 'default') return normalizedVariant(initialDefaultModel);
    return normalizedVariant(runtimeSession?.model);
  });
  const [draftAgent, setDraftAgent] = useState<string | null>(() => {
    if (mode === 'default') return initialDefaultAgent;
    return runtimeSession?.agent ?? null;
  });

  const [query, setQuery] = useState('');
  const [applying, setApplying] = useState(false);
  const [applyError, setApplyError] = useState<ApplyErrorState | null>(null);

  const initDraftFromSession = useCallback(
    (session: SessionInfo) => {
      if (draftDirtyRef.current) return;
      if (session.model) {
        setCurrentModel(toComparableRef(session.model));
        setDraftRef({ id: session.model.id, providerID: session.model.providerID });
        setDraftVariant(normalizedVariant(session.model));
      }
      if (session.agent) {
        setCurrentAgent(session.agent);
        setDraftAgent(session.agent);
      }
    },
    [],
  );

  const loadCatalog = useCallback(async () => {
    if (!mountedRef.current) return;
    setLoading(true);
    let location: { directory: string } | undefined;
    if (sessionId) {
      try {
        const session = await api.getSession(sessionId);
        if (!mountedRef.current) return;
        setSessionInfo(session);
        initDraftFromSession(session);
        const directory = session.location?.directory;
        if (directory) location = { directory };
      } catch {
        // Session details are best-effort; the catalog still loads without a location.
      }
    }

    const [modelsResult, agentsResult, defaultResult] = await Promise.allSettled([
      api.listModels(location),
      api.listAgents(location),
      api.getDefaultModel(location),
    ]);
    if (!mountedRef.current) return;

    let nextModels: ModelInfo[] | null = null;
    let nextAgents: AgentInfo[] | null = null;
    let nextDefault: ModelInfo | null = null;

    if (modelsResult.status === 'fulfilled') {
      nextModels = Array.isArray(modelsResult.value) ? modelsResult.value : [];
      setModels(nextModels);
      setModelsError(null);
    } else {
      setModelsError(errorDetails(modelsResult.reason));
    }

    if (agentsResult.status === 'fulfilled') {
      nextAgents = visibleAgents(Array.isArray(agentsResult.value) ? agentsResult.value : []);
      setAgents(nextAgents);
      setAgentsError(null);
    } else {
      setAgentsError(errorDetails(agentsResult.reason));
    }

    if (defaultResult.status === 'fulfilled' && defaultResult.value) {
      nextDefault = defaultResult.value;
      setServerDefaultModel(nextDefault);
    }

    if (nextModels !== null || nextAgents !== null || nextDefault !== null) {
      catalogCache = {
        models: nextModels ?? catalogCache?.models ?? [],
        agents: nextAgents ?? catalogCache?.agents ?? [],
        defaultModel: nextDefault ?? catalogCache?.defaultModel ?? null,
      };
    }
    setLoading(false);
  }, [initDraftFromSession, sessionId]);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  const allVisible = useMemo(() => (models ?? []).filter(isVisibleModel), [models]);
  const filtered = useMemo(
    () => (query.trim() ? allVisible.filter((model) => modelMatchesQuery(model, query)) : allVisible),
    [allVisible, query],
  );
  const groups = useMemo(() => groupModels(filtered), [filtered]);

  const draftKey = draftRef ? modelKeyOfRef(draftRef) : null;
  const draftInfo = useMemo(
    () => (draftKey ? (allVisible.find((model) => modelKeyOfInfo(model) === draftKey) ?? null) : null),
    [allVisible, draftKey],
  );
  const variants = useMemo(() => variantIds(draftInfo), [draftInfo]);
  const tokenTotal = useMemo(() => sessionTokenTotal(sessionInfo?.tokens), [sessionInfo]);

  const storedUnavailable =
    mode === 'default' &&
    initialDefaultModel !== null &&
    models !== null &&
    !allVisible.some((model) => modelKeyOfInfo(model) === modelKeyOfRef(initialDefaultModel));

  const draftFull: ModelRef | null = draftRef
    ? { id: draftRef.id, providerID: draftRef.providerID, ...(draftVariant ? { variant: draftVariant } : {}) }
    : null;

  const draftInList = Boolean(draftKey && allVisible.some((model) => modelKeyOfInfo(model) === draftKey));
  const draftMatchesCurrent = sameModelRef(draftFull, currentModel);
  const draftIsTooLong =
    mode === 'switch' && draftInfo !== null && modelTooLongForSession(draftInfo, tokenTotal);

  let hasValidChoice = false;
  if (mode === 'default') {
    hasValidChoice = draftRef === null ? true : draftInList;
  } else if (mode === 'switch') {
    hasValidChoice = Boolean(draftRef && draftInList && !draftMatchesCurrent && !draftIsTooLong);
  } else {
    hasValidChoice = Boolean(draftRef && (draftInList || draftMatchesCurrent));
  }
  if (models === null) hasValidChoice = false;

  const serverBlocked = mode !== 'default' && (status === 'offline' || status === 'unauthorized');
  const applyDisabled =
    applying ||
    (loading && models === null) ||
    (modelsError !== null && models === null) ||
    !hasValidChoice ||
    serverBlocked ||
    (mode !== 'default' && !sessionId);

  const markDirty = () => {
    draftDirtyRef.current = true;
  };

  const selectModel = (model: ModelInfo) => {
    markDirty();
    setApplyError(null);
    const sameModel = draftKey === modelKeyOfInfo(model);
    setDraftRef({ id: model.id, providerID: model.providerID });
    if (!sameModel) setDraftVariant('');
  };

  const selectServerDefault = () => {
    markDirty();
    setApplyError(null);
    setDraftRef(null);
    setDraftVariant('');
  };

  const selectAgent = (agentId: string) => {
    markDirty();
    setApplyError(null);
    setDraftAgent(agentId);
  };

  const handleApply = async () => {
    if (applyDisabled || applying) return;
    setApplying(true);
    setApplyError(null);
    try {
      if (mode === 'default') {
        if (draftRef && !draftInList) {
          setApplyError({
            title: 'That model isn’t available on this server.',
            details: `${draftRef.providerID}/${draftRef.id} is not in the loaded model list. Choose another model or Server default.`,
          });
          return;
        }
        settings.setDefaultModel(draftFull);
        settings.setDefaultAgent(draftAgent);
        closeModelPicker();
        return;
      }

      if (!sessionId) return;

      const modelChanged = Boolean(draftFull && !sameModelRef(draftFull, currentModel));
      const agentChanged = Boolean(draftAgent && draftAgent !== currentAgent);

      if (modelChanged && draftFull) {
        try {
          await api.setSessionModel(sessionId, draftFull);
        } catch (applyFailure) {
          setApplyError({ title: 'Couldn’t change the model.', details: errorDetails(applyFailure) });
          return;
        }
        setCurrentModel(toComparableRef(draftFull));
      }

      if (agentChanged && draftAgent) {
        try {
          await api.setSessionAgent(sessionId, draftAgent);
        } catch (applyFailure) {
          setApplyError({
            title: modelChanged
              ? 'Model changed, but the agent couldn’t be switched.'
              : 'Couldn’t change the agent.',
            details: errorDetails(applyFailure),
          });
          return;
        }
        setCurrentAgent(draftAgent);
      }

      const appliedCallback = onAppliedRef.current;
      void reloadSession(sessionId).catch(() => undefined);
      closeModelPicker();
      if (mode === 'switch') appliedCallback?.();
    } finally {
      setApplying(false);
    }
  };

  const title = mode === 'switch' ? 'Switch model' : 'Choose a model';
  const subtitle = mode === 'default' ? 'New conversations' : 'This conversation';
  const applyLabel =
    mode === 'switch' ? 'Use model and try again' : mode === 'default' ? 'Use for new sessions' : 'Use for this session';
  const applyCaption =
    mode === 'default' ? 'Applies to new conversations.' : 'Applies to this conversation’s next turns.';

  const retryButton = (testid: string) => (
    <Button variant="secondary" size="sm" onClick={() => void loadCatalog()} data-testid={testid}>
      Retry
    </Button>
  );

  return (
    <Sheet
      open
      onClose={closeModelPicker}
      title={<span data-testid="model-picker-title">{title}</span>}
      data-testid={mode === 'switch' ? 'switch-model-sheet' : 'model-picker-sheet'}
      maxWidth={560}
      footer={
        <div className={styles.applyBar} data-testid="model-picker-apply-bar">
          {applyError && (
            <Notice
              tone="attention"
              title={applyError.title}
              details={applyError.details}
              copyDetails
              action={
                <Button variant="secondary" size="sm" onClick={() => void handleApply()} data-testid="model-picker-apply-retry">
                  Retry
                </Button>
              }
            />
          )}
          {serverBlocked && (
            <Notice tone="attention" title="Connect to the server to change models." />
          )}
          <p className={styles.applyCaption}>{applyCaption}</p>
          <Button
            variant="primary"
            size="lg"
            fullWidth
            loading={applying}
            disabled={applyDisabled}
            onClick={() => void handleApply()}
            data-testid="model-picker-apply"
          >
            {applyLabel}
          </Button>
        </div>
      }
    >
      <div className={styles.pickerStack}>
        <p className={styles.pickerSubtitle}>{subtitle}</p>

        {draftInfo && variants.length > 0 && (
          <div className={styles.thinkingRow}>
            <span className="text-label">Thinking</span>
            <div className={styles.thinkingChips} role="group" aria-label="Thinking level">
              <Chip
                selected={draftVariant === ''}
                onClick={() => {
                  markDirty();
                  setDraftVariant('');
                }}
                data-testid="thinking-level-default"
              >
                Default
              </Chip>
              {variants.map((variant) => (
                <Chip
                  key={variant}
                  selected={draftVariant === variant}
                  onClick={() => {
                    markDirty();
                    setDraftVariant(variant);
                  }}
                  data-testid={`thinking-level-${variant}`}
                >
                  {variantLabel(variant)}
                </Chip>
              ))}
            </div>
          </div>
        )}

        <Field
          label="Search models"
          hideLabel
          leadingIcon="search"
          placeholder="Search models"
          value={query}
          data-testid="model-picker-search"
          autoComplete="off"
          onChange={(event) => setQuery(event.target.value)}
        />

        {modelsError && models === null && (
          <Notice
            tone="attention"
            title="Couldn’t load models."
            message="Check the server connection and try again."
            details={modelsError}
            copyDetails
            action={retryButton('model-picker-retry')}
          />
        )}
        {modelsError && models !== null && (
          <Notice
            tone="info"
            title="Couldn’t refresh models. Showing the last list."
            details={modelsError}
            action={retryButton('model-picker-retry')}
          />
        )}

        {loading && models === null ? (
          <div aria-live="polite">
            <Skeleton rows={4} />
            <p className="text-secondary">Loading models…</p>
          </div>
        ) : models !== null ? (
          <div className={styles.sectionStack}>
            {mode === 'default' && (
              <button
                type="button"
                className={cn(styles.modelRow, draftRef === null && styles.modelRowSelected)}
                aria-pressed={draftRef === null}
                onClick={selectServerDefault}
                data-testid="model-picker-server-default"
              >
                <span className={cn(styles.radioCircle, draftRef === null && styles.radioCircleSelected)} aria-hidden="true" />
                <span className={styles.modelRowText}>
                  <span className={styles.modelRowTitleLine}>
                    <span className={styles.modelRowTitle}>
                      {serverDefaultModel?.name?.trim() ? serverDefaultModel.name : 'Server default'}
                    </span>
                  </span>
                  <span className={styles.modelRowSupporting}>
                    {serverDefaultModel ? serverDefaultModel.providerID : 'Use the server’s default model.'}
                  </span>
                </span>
              </button>
            )}

            {storedUnavailable && initialDefaultModel && (
              <button
                type="button"
                className={styles.modelRow}
                disabled
                aria-disabled="true"
                data-testid={`model-option-${initialDefaultModel.providerID}-${initialDefaultModel.id}`}
              >
                <span className={styles.radioCircle} aria-hidden="true" />
                <span className={styles.modelRowText}>
                  <span className={styles.modelRowTitle}>{initialDefaultModel.id}</span>
                  <span className={styles.modelRowSupporting}>Unavailable on this server</span>
                </span>
              </button>
            )}

            {allVisible.length === 0 ? (
              <Notice
                tone="info"
                title="No models are available from this server."
                action={retryButton('model-picker-retry')}
              />
            ) : filtered.length === 0 ? (
              <div className={styles.sectionStack}>
                <p className="text-secondary">No models match “{query.trim()}”.</p>
                <div>
                  <Button variant="tertiary" size="sm" onClick={() => setQuery('')}>
                    Clear search
                  </Button>
                </div>
              </div>
            ) : (
              groups.map((group) => (
                <div key={group.providerID} className={styles.sectionStack}>
                  <span className={cn('text-label', styles.providerLabel)}>{group.providerID}</span>
                  {group.models.map((model) => {
                    const key = modelKeyOfInfo(model);
                    const selected = draftKey === key;
                    const isCurrentSwitch =
                      mode === 'switch' && currentModel !== null && key === modelKeyOfRef(currentModel);
                    const tooLong = mode === 'switch' && modelTooLongForSession(model, tokenTotal);
                    const rowDisabled = applying || isCurrentSwitch || tooLong;
                    const supporting = isCurrentSwitch
                      ? 'Current model'
                      : tooLong
                        ? 'Conversation too long for this model'
                        : model.id;
                    return (
                      <button
                        key={key}
                        type="button"
                        className={cn(styles.modelRow, selected && styles.modelRowSelected)}
                        aria-pressed={selected}
                        aria-disabled={rowDisabled || undefined}
                        disabled={rowDisabled}
                        onClick={() => selectModel(model)}
                        data-testid={`model-option-${model.providerID}-${model.id}`}
                      >
                        <span
                          className={cn(styles.radioCircle, selected && styles.radioCircleSelected)}
                          aria-hidden="true"
                        />
                        <span className={styles.modelRowText}>
                          <span className={styles.modelRowTitleLine}>
                            <span className={styles.modelRowTitle}>{model.name}</span>
                            {isFreeModel(model) && <span className={styles.freeChip}>Free</span>}
                          </span>
                          <span className={styles.modelRowSupporting}>{supporting}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>
        ) : null}

        <div className={styles.sectionStack}>
          <SectionLabel>Agent</SectionLabel>
          {agentsError && agents === null && (
            <Notice
              tone="attention"
              title="Couldn’t load agents."
              details={agentsError}
              action={retryButton('model-picker-agents-retry')}
            />
          )}
          {agentsError && agents !== null && (
            <Notice
              tone="info"
              title="Couldn’t refresh agents. Showing the last list."
              details={agentsError}
              action={retryButton('model-picker-agents-retry')}
            />
          )}
          {loading && agents === null ? (
            <p className="text-secondary" aria-live="polite">
              Loading agents…
            </p>
          ) : agents !== null ? (
            agents.length === 0 ? (
              <p className="text-secondary">No agents are available from this server.</p>
            ) : (
              agents.map((agent) => {
                const selected = draftAgent === agent.id;
                return (
                  <button
                    key={agent.id}
                    type="button"
                    className={cn(styles.modelRow, selected && styles.modelRowSelected)}
                    aria-pressed={selected}
                    onClick={() => selectAgent(agent.id)}
                    data-testid={`agent-option-${agent.id}`}
                  >
                    <span
                      className={cn(styles.radioCircle, selected && styles.radioCircleSelected)}
                      aria-hidden="true"
                    />
                    <span className={styles.modelRowText}>
                      <span className={styles.modelRowTitle}>{agentDisplayName(agent.id, agent.name)}</span>
                      {agentDescription(agent) && (
                        <span className={styles.modelRowSupporting}>{agentDescription(agent)}</span>
                      )}
                    </span>
                  </button>
                );
              })
            )
          ) : null}
        </div>
      </div>
    </Sheet>
  );
}

export function ModelPickerHost() {
  const picker = useModelPicker();
  const settings = useSettings();
  const [openSeq, setOpenSeq] = useState(0);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (picker.isOpen && !wasOpenRef.current) setOpenSeq((value) => value + 1);
    wasOpenRef.current = picker.isOpen;
  }, [picker.isOpen]);

  if (!picker.isOpen) return null;

  return (
    <ModelPickerSheet
      key={`${picker.mode}:${picker.sessionId ?? ''}:${openSeq}`}
      mode={picker.mode}
      sessionId={picker.sessionId}
      onApplied={picker.onApplied}
      initialDefaultModel={settings.defaultModel}
      initialDefaultAgent={settings.defaultAgent}
    />
  );
}
