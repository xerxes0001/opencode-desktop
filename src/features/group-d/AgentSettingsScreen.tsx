import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../shared/api/api';
import { errorDetails } from '../../shared/api/errors';
import type { AgentInfo } from '../../shared/api/types';
import { useConnection } from '../../shared/state/connection';
import { useSettings } from '../../shared/state/settings';
import {
  Button,
  Icon,
  ListRow,
  Mark,
  Notice,
  Screen,
  SectionLabel,
  Skeleton,
  TopBar,
} from '../../shared/ui';
import { cn } from '../../shared/utils/cn';
import { agentDescription, agentDisplayName, visibleAgents } from './helpers';
import { useBack } from './hooks';
import styles from './group-d.module.css';

export function AgentSettingsScreen() {
  const onBack = useBack('/settings');
  const settings = useSettings();
  const { status } = useConnection();
  const [agents, setAgents] = useState<AgentInfo[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const clearedInvalidRef = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const loaded = visibleAgents(await api.listAgents());
      setAgents(loaded);
    } catch (loadError) {
      setError(errorDetails(loadError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const [showInvalidNote, setShowInvalidNote] = useState(false);

  // A stored default that no longer exists on the server falls back to Server default.
  useEffect(() => {
    if (agents === null || clearedInvalidRef.current) return;
    if (settings.defaultAgent && !agents.some((agent) => agent.id === settings.defaultAgent)) {
      clearedInvalidRef.current = true;
      setShowInvalidNote(true);
      settings.setDefaultAgent(null);
    }
  }, [agents, settings]);

  const selectedAgent = useMemo(() => {
    if (!settings.defaultAgent) return null;
    if (agents && !agents.some((agent) => agent.id === settings.defaultAgent)) return null;
    return settings.defaultAgent;
  }, [agents, settings.defaultAgent]);

  const selectedInvalid = showInvalidNote;

  const isOffline = status === 'offline';

  return (
    <Screen width="settings" data-testid="agent-settings">
      <TopBar onBack={onBack} title="Agent" />
      <div className={cn(styles.pageStack, styles.pageStackTight)}>
        <div className={styles.sectionStack}>
          <SectionLabel>Default for new conversations</SectionLabel>
          <p className="text-secondary">
            New conversations start with this agent. You can still change the agent for any
            conversation from the model picker.
          </p>
        </div>

        {error && (
          <Notice
            tone="attention"
            title="Couldn’t load agents."
            message="Check the server connection and try again. Server default is still available."
            details={error}
            copyDetails
            action={
              <Button variant="secondary" size="sm" onClick={() => void load()} data-testid="agent-settings-retry">
                Retry
              </Button>
            }
          />
        )}

        {loading && agents === null ? (
          <div aria-live="polite">
            <Skeleton rows={3} />
            <span className="sr-only">Loading agents…</span>
          </div>
        ) : (
          <div className={cn(styles.groupCard, isOffline && styles.stale)}>
            <ListRow
              leading={<Mark icon="bot" size="sm" tone="neutral" />}
              title="Server default"
              supporting="Use whatever the server recommends."
              selected={selectedAgent === null}
              trailing={
                selectedAgent === null ? <Icon name="check" size="sm" className={styles.checkIcon} /> : undefined
              }
              onClick={() => settings.setDefaultAgent(null)}
              data-testid="agent-option-server-default"
              aria-label="Server default. Use whatever the server recommends."
            />
            {(agents ?? []).map((agent) => {
              const selected = selectedAgent === agent.id;
              return (
                <ListRow
                  key={agent.id}
                  leading={<Mark icon="bot" size="sm" tone="accent" />}
                  title={agentDisplayName(agent.id, agent.name)}
                  supporting={agentDescription(agent)}
                  selected={selected}
                  trailing={selected ? <Icon name="check" size="sm" className={styles.checkIcon} /> : undefined}
                  onClick={() => settings.setDefaultAgent(agent.id)}
                  data-testid={`agent-option-${agent.id}`}
                  aria-label={agentDisplayName(agent.id, agent.name)}
                />
              );
            })}
          </div>
        )}

        {isOffline && (
          <p className="text-secondary">
            You’re offline. The last agent list is shown; your choice is saved on this computer and
            checked again when the server is reachable.
          </p>
        )}
        {selectedInvalid && (
          <p className="text-secondary">
            The saved agent isn’t available on this server, so Server default is selected.
          </p>
        )}
        {!loading && agents !== null && agents.length === 0 && (
          <p className="text-secondary">No agents are available from this server. Server default will be used.</p>
        )}
      </div>
    </Screen>
  );
}
