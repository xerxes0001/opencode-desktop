import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useConnection } from '../../shared/state/connection';
import { Button, Icon, IconButton, Mark, Notice, Screen } from '../../shared/ui';
import styles from './group-a.module.css';
import { safeNextFrom } from './utils';

export function WelcomeScreen() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { profiles } = useConnection();
  const [showDemoNotice, setShowDemoNotice] = useState(false);
  const next = safeNextFrom(searchParams);
  const hasProfile = profiles.length > 0;

  const handleConnect = () => {
    navigate(next ? `/servers/new?next=${encodeURIComponent(next)}` : '/servers/new');
  };

  return (
    <Screen width="reading" scroll={false}>
      <div className={styles.fillRoot}>
        <div className={styles.scrollArea}>
          <div className={styles.brandRow}>
            <div className={styles.brandLeft}>
              <Mark icon="terminalSquare" tone="accent" size="sm" />
              <span className={styles.brandTitle}>OpenCode Connection</span>
            </div>
            {hasProfile && (
              <IconButton
                icon="settings"
                aria-label="Settings"
                data-testid="welcome-settings"
                onClick={() => navigate('/settings')}
              />
            )}
          </div>

          <h1 className={styles.heroTitle} data-testid="welcome-question">
            Where do you want to work?
          </h1>

          <div className={styles.pageStack}>
            <div data-testid="welcome-choices">
              <button
                type="button"
                role="radio"
                aria-checked="true"
                className={styles.choiceCard}
                onClick={() => undefined}
              >
                <Mark icon="laptop" tone="accent" />
                <span className={styles.choiceTexts}>
                  <span className={styles.choiceTitle}>On my computer</span>
                  <span className={styles.secondaryText}>
                    Connect to OpenCode running on your computer.
                  </span>
                </span>
                <span className={styles.radioMark} aria-hidden="true">
                  <Icon name="check" size="inline" />
                </span>
              </button>
            </div>

            <div className={styles.quietRow}>
              <Button
                variant="ghost"
                size="sm"
                data-testid="welcome-demo"
                onClick={() => setShowDemoNotice(true)}
              >
                Just show me
              </Button>
            </div>

            {showDemoNotice && (
              <Notice
                tone="info"
                message="Offline preview isn’t included in this desktop build. Connect a server to continue."
                data-testid="welcome-demo-notice"
              />
            )}
          </div>
        </div>

        <div className={styles.pinnedFooter}>
          <Button
            variant="primary"
            size="lg"
            fullWidth
            data-testid="welcome-primary"
            onClick={handleConnect}
          >
            Connect to my computer
          </Button>
        </div>
      </div>
    </Screen>
  );
}
