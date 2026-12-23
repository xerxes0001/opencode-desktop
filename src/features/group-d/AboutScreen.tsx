import { useConnection } from '../../shared/state/connection';
import { Mark, Notice, Screen, SectionLabel, TopBar } from '../../shared/ui';
import { APP_VERSION } from './helpers';
import { useBack } from './hooks';
import styles from './group-d.module.css';

function statusLabel(status: string): string {
  switch (status) {
    case 'online':
      return 'Connected';
    case 'offline':
      return 'Offline';
    case 'unauthorized':
      return 'Password changed';
    case 'connecting':
      return 'Connecting…';
    default:
      return 'Not checked';
  }
}

export function AboutScreen() {
  const onBack = useBack('/settings');
  const { profile, status, serverInfo } = useConnection();

  const rows: Array<{ label: string; value: string; mono?: boolean }> = [
    { label: 'Server', value: profile?.name ?? 'Not connected' },
    { label: 'Server address', value: profile?.url ?? '—', mono: true },
    { label: 'Connection', value: statusLabel(status) },
    { label: 'Server version', value: serverInfo?.version ?? '—', mono: true },
    { label: 'App version', value: APP_VERSION, mono: true },
    { label: 'Platform', value: 'Browser' },
  ];

  return (
    <Screen width="settings" data-testid="about-screen">
      <TopBar onBack={onBack} title="About" />
      <div className={styles.pageStack}>
        <div className={styles.sectionStack}>
          <div className={styles.previewHead}>
            <Mark icon="laptop" size="md" tone="accent" />
            <span className="text-headline">OpenCode Desktop</span>
          </div>
          <p className="text-secondary">
            Help &amp; About — a desktop client for OpenCode 2 servers. Connect to OpenCode running on
            your computer, then work from this window.
          </p>
          <p className={styles.footerCaption}>{`Version ${APP_VERSION}`}</p>
        </div>

        <div className={styles.sectionStack}>
          <SectionLabel>Diagnostics</SectionLabel>
          <div className={styles.groupCard}>
            {rows.map((row) => (
              <div key={row.label} className={styles.kvRow}>
                <span className={styles.kvLabel}>{row.label}</span>
                <span className={row.mono ? `${styles.kvValue} ${styles.monoValue}` : styles.kvValue}>
                  {row.value}
                </span>
              </div>
            ))}
          </div>
        </div>

        <Notice
          tone="info"
          icon="shield"
          title="Storage on this computer"
          message="Settings and server profiles are stored locally in this browser on this computer. Passwords are only sent to the server you configured."
        />

        <div className={styles.sectionStack}>
          <SectionLabel>Licences</SectionLabel>
          <p className="text-secondary">
            OpenCode Desktop is built with React, TypeScript and Vite. Icons are from the Lucide
            outline set. Server profiles, settings and passwords stay on this computer.
          </p>
        </div>
      </div>
    </Screen>
  );
}
