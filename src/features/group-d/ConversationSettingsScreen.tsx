import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../shared/api/api';
import type { ModelInfo } from '../../shared/api/types';
import { openModelPicker } from '../../shared/state/modelPicker';
import { useSettings } from '../../shared/state/settings';
import { ListRow, Mark, Screen, Switch, TopBar } from '../../shared/ui';
import { agentDisplayName, formatModelRefLabel } from './helpers';
import { useBack } from './hooks';
import styles from './group-d.module.css';

export function ConversationSettingsScreen() {
  const navigate = useNavigate();
  const onBack = useBack('/settings');
  const settings = useSettings();
  const [models, setModels] = useState<ModelInfo[] | null>(null);

  // Best-effort: resolve the saved default model to a display name when possible.
  useEffect(() => {
    let cancelled = false;
    api
      .listModels()
      .then((loaded) => {
        if (!cancelled) setModels(loaded);
      })
      .catch(() => {
        // Keep the stored ref label; the picker loads the full list when opened.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const modelSubtitle = settings.defaultModel
    ? formatModelRefLabel(settings.defaultModel, models)
    : 'Server default';
  const agentSubtitle = settings.defaultAgent ? agentDisplayName(settings.defaultAgent) : 'Server default';

  return (
    <Screen width="settings" data-testid="conversation-settings">
      <TopBar onBack={onBack} title="Conversations" />
      <div className={styles.pageStack}>
        <div className={styles.groupCard}>
          <ListRow
            leading={<Mark icon="sparkles" size="sm" tone="accent" />}
            title="Default model"
            supporting={modelSubtitle}
            chevron
            onClick={() => openModelPicker({ mode: 'default' })}
            data-testid="conversation-default-model"
            aria-label={`Default model, ${modelSubtitle}`}
          />
          <ListRow
            leading={<Mark icon="bot" size="sm" tone="neutral" />}
            title="Default agent"
            supporting={agentSubtitle}
            chevron
            onClick={() => navigate('/settings/agent')}
            data-testid="conversation-default-agent"
            aria-label={`Default agent, ${agentSubtitle}`}
          />
        </div>

        <div className={styles.groupCard}>
          <div className={styles.switchCardInner}>
            <Switch
              label="Show reasoning while running"
              description="Show the agent’s thinking as it streams."
              checked={settings.showReasoning}
              onChange={(next) => settings.setShowReasoning(next)}
              data-testid="conversation-show-reasoning"
            />
          </div>
          <div className={styles.switchCardInner}>
            <Switch
              label="Send with Enter"
              description={
                settings.sendWithEnter
                  ? 'Press Enter to send. Shift+Enter adds a new line.'
                  : 'Press Ctrl/⌘+Enter to send.'
              }
              checked={settings.sendWithEnter}
              onChange={(next) => settings.setSendWithEnter(next)}
              data-testid="conversation-send-with-enter"
            />
          </div>
        </div>
      </div>
    </Screen>
  );
}
