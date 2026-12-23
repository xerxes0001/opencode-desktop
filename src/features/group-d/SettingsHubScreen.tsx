import { useMemo, useState, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useConnection } from '../../shared/state/connection';
import { useSettings } from '../../shared/state/settings';
import {
  Field,
  Icon,
  ListRow,
  Mark,
  Screen,
  SectionLabel,
  TopBar,
  type IconName,
} from '../../shared/ui';
import { cn } from '../../shared/utils/cn';
import { agentDisplayName, APP_VERSION, formatModelRefLabel } from './helpers';
import { useBack } from './hooks';
import styles from './group-d.module.css';

interface HubEntry {
  testid: string;
  title: string;
  subtitle: string;
  icon: IconName;
  to: string;
  keywords: string;
  /** Nested destinations only appear while searching. */
  searchOnly?: boolean;
}

export function SettingsHubScreen() {
  const navigate = useNavigate();
  const onBack = useBack('/home');
  const { profile, status } = useConnection();
  const settings = useSettings();
  const [query, setQuery] = useState('');

  const serverStatusLabel =
    status === 'online'
      ? 'Connected'
      : status === 'offline' || status === 'unauthorized'
        ? 'Offline'
        : 'Not checked';
  const serverSubtitle = profile ? `${profile.name} · ${serverStatusLabel}` : `No server · ${serverStatusLabel}`;

  const entries = useMemo<HubEntry[]>(() => {
    const agentSubtitle = settings.defaultAgent
      ? agentDisplayName(settings.defaultAgent)
      : 'Server default';
    const modelSubtitle = settings.defaultModel
      ? formatModelRefLabel(settings.defaultModel, null)
      : 'Server default';
    return [
      {
        testid: 'settings-row-server',
        title: 'Server',
        subtitle: serverSubtitle,
        icon: 'server',
        to: '/servers',
        keywords: 'server servers connection profile address laptop computer',
      },
      {
        testid: 'settings-row-agent',
        title: 'Agent',
        subtitle: agentSubtitle,
        icon: 'bot',
        to: '/settings/agent',
        keywords: 'agent default agent build plan general explore',
      },
      {
        testid: 'settings-row-conversations',
        title: 'Conversations',
        subtitle: modelSubtitle,
        icon: 'messageSquare',
        to: '/settings/conversations',
        keywords: 'conversations conversation defaults default model reasoning send enter',
      },
      {
        testid: 'settings-row-app',
        title: 'This app',
        subtitle: 'Appearance, notifications, voice',
        icon: 'sliders',
        to: '/settings/app',
        keywords: 'this app appearance notifications voice colors colours theme',
      },
      {
        testid: 'settings-row-help',
        title: 'Help',
        subtitle: 'About and diagnostics',
        icon: 'help',
        to: '/settings/about',
        keywords: 'help about diagnostics version licences licenses',
      },
      {
        testid: 'settings-row-appearance',
        title: 'Appearance',
        subtitle: 'Colours, mode, text & motion',
        icon: 'palette',
        to: '/settings/appearance',
        keywords: 'appearance colours colors theme mode graphite text size motion',
        searchOnly: true,
      },
      {
        testid: 'settings-row-notifications',
        title: 'Notifications',
        subtitle: 'Finished work, questions, quiet hours',
        icon: 'bell',
        to: '/settings/notifications',
        keywords: 'notifications quiet hours alerts finished questions long work',
        searchOnly: true,
      },
      {
        testid: 'settings-row-voice',
        title: 'Voice typing',
        subtitle: 'Speech models and language',
        icon: 'mic',
        to: '/settings/voice',
        keywords: 'voice typing speech microphone language dictation',
        searchOnly: true,
      },
      {
        testid: 'settings-row-about',
        title: 'About',
        subtitle: 'Version, diagnostics, licences',
        icon: 'info',
        to: '/settings/about',
        keywords: 'about version diagnostics licences licenses help',
        searchOnly: true,
      },
    ];
  }, [profile, serverStatusLabel, settings.defaultAgent, settings.defaultModel]);

  const trimmed = query.trim().toLowerCase();
  const visible = useMemo(() => {
    if (!trimmed) return entries.filter((entry) => !entry.searchOnly);
    return entries.filter((entry) =>
      `${entry.title} ${entry.subtitle} ${entry.keywords}`.toLowerCase().includes(trimmed),
    );
  }, [entries, trimmed]);

  const onSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' && visible.length > 0) {
      event.preventDefault();
      navigate(visible[0].to);
    }
  };

  return (
    <Screen width="settings" data-testid="settings-hub">
      <TopBar onBack={onBack} backLabel="Back to conversations" />
      <div className={styles.pageStack}>
        <h1 className="text-large-title">Settings</h1>
        <div className={styles.stackGap4}>
          <div className={styles.searchWrap}>
            <Field
              label="Search settings"
              hideLabel
              leadingIcon="search"
              placeholder="Search settings"
              value={query}
              data-testid="settings-search"
              autoComplete="off"
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={onSearchKeyDown}
              suffix={
                query ? (
                  <button
                    type="button"
                    className={styles.clearButton}
                    aria-label="Clear search"
                    onClick={() => setQuery('')}
                  >
                    <Icon name="close" size="inline" />
                  </button>
                ) : undefined
              }
            />
          </div>

          {visible.length > 0 ? (
            <div className={styles.groupCard} role="list">
              {visible.map((entry) => (
                <ListRow
                  key={entry.testid}
                  leading={<Mark icon={entry.icon} size="sm" tone="neutral" />}
                  title={entry.title}
                  supporting={entry.subtitle}
                  chevron
                  onClick={() => navigate(entry.to)}
                  data-testid={entry.testid}
                  aria-label={`${entry.title}, ${entry.subtitle}`}
                />
              ))}
            </div>
          ) : (
            <p className={cn('text-secondary')}>No settings match ‘{query.trim()}’.</p>
          )}

          <div className={styles.sectionStack} data-testid="settings-shortcuts">
            <SectionLabel>Keyboard shortcuts</SectionLabel>
            <div className={styles.groupCard}>
              <ListRow
                leading={<Mark icon="keyboard" size="sm" tone="neutral" />}
                title="Send prompt · new line"
                supporting="Inside the composer"
                trailing={<span className={styles.shortcutKeys}>Enter / Shift+Enter</span>}
                twoLine
              />
              <ListRow
                leading={<Mark icon="keyboard" size="sm" tone="neutral" />}
                title="Force send"
                supporting="In the composer, even with Enter-to-send off"
                trailing={<span className={styles.shortcutKeys}>Ctrl/⌘+Enter</span>}
                twoLine
              />
              <ListRow
                leading={<Mark icon="keyboard" size="sm" tone="neutral" />}
                title="Close overlay · clear focus"
                supporting="Closes an open sheet, dialog or menu; otherwise clears focus"
                trailing={<span className={styles.shortcutKeys}>Esc</span>}
                twoLine
              />
              <ListRow
                leading={<Mark icon="keyboard" size="sm" tone="neutral" />}
                title="Move through session lists"
                supporting="When a conversation row has focus"
                trailing={<span className={styles.shortcutKeys}>↑ / ↓</span>}
                twoLine
              />
              <ListRow
                leading={<Mark icon="keyboard" size="sm" tone="neutral" />}
                title="Focus conversation search"
                supporting="On Home and All conversations"
                trailing={<span className={styles.shortcutKeys}>/</span>}
                twoLine
              />
              <ListRow
                leading={<Mark icon="keyboard" size="sm" tone="neutral" />}
                title="Jump to a conversation"
                supporting="From anywhere"
                trailing={<span className={styles.shortcutKeys}>Ctrl/⌘+K</span>}
                twoLine
              />
            </div>
          </div>

          <p className={styles.footerCaption}>{`OpenCode Desktop ${APP_VERSION}`}</p>
        </div>
      </div>
    </Screen>
  );
}
