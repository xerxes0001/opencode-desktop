import { useNavigate } from 'react-router-dom';
import { ListRow, Mark, Screen, TopBar, type IconName } from '../../shared/ui';
import { APP_VERSION } from './helpers';
import { useBack } from './hooks';
import styles from './group-d.module.css';

interface AppRow {
  testid: string;
  title: string;
  subtitle: string;
  icon: IconName;
  to: string;
}

const ROWS: AppRow[] = [
  {
    testid: 'this-app-row-appearance',
    title: 'Appearance',
    subtitle: 'Colours, mode, text & motion',
    icon: 'palette',
    to: '/settings/appearance',
  },
  {
    testid: 'this-app-row-notifications',
    title: 'Notifications',
    subtitle: 'Finished work, questions, quiet hours',
    icon: 'bell',
    to: '/settings/notifications',
  },
  {
    testid: 'this-app-row-voice',
    title: 'Voice typing',
    subtitle: 'Speech models and language',
    icon: 'mic',
    to: '/settings/voice',
  },
  {
    testid: 'this-app-row-about',
    title: 'About',
    subtitle: 'Version, diagnostics, licences',
    icon: 'info',
    to: '/settings/about',
  },
];

export function ThisAppScreen() {
  const navigate = useNavigate();
  const onBack = useBack('/settings');

  return (
    <Screen width="settings" data-testid="this-app-settings">
      <TopBar onBack={onBack} title="This app" />
      <div className={styles.pageStack}>
        <div className={styles.groupCard}>
          {ROWS.map((row) => (
            <ListRow
              key={row.testid}
              leading={<Mark icon={row.icon} size="sm" tone="accent" />}
              title={row.title}
              supporting={row.subtitle}
              chevron
              onClick={() => navigate(row.to)}
              data-testid={row.testid}
              aria-label={`${row.title}, ${row.subtitle}`}
            />
          ))}
        </div>
        <p className={styles.footerCaption}>{`OpenCode Desktop ${APP_VERSION}`}</p>
      </div>
    </Screen>
  );
}
