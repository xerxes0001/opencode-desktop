import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useSettings } from '../../shared/state/settings';
import { toast } from '../../shared/state/toast';
import { Button, Field, Icon, InAppAlert, Mark, Screen, SectionLabel, Switch, TopBar } from '../../shared/ui';
import { isQuietAt, isValidTimeString } from './helpers';
import { useBack } from './hooks';
import styles from './group-d.module.css';

export function NotificationsScreen() {
  const onBack = useBack('/settings/app');
  const settings = useSettings();
  const notifications = settings.notifications;

  const [fromDraft, setFromDraft] = useState(notifications.quietFrom);
  const [toDraft, setToDraft] = useState(notifications.quietTo);
  const [formatError, setFormatError] = useState<string | null>(null);
  const [testAlertVisible, setTestAlertVisible] = useState(false);

  const equalTimes = fromDraft === toDraft && isValidTimeString(fromDraft) && isValidTimeString(toDraft);

  const handleTimeChange = (which: 'from' | 'to', value: string) => {
    if (which === 'from') setFromDraft(value);
    else setToDraft(value);

    if (!isValidTimeString(value)) {
      setFormatError('Enter a time as HH:MM.');
      return;
    }
    setFormatError(null);
    settings.updateNotifications(which === 'from' ? { quietFrom: value } : { quietTo: value });
  };

  const handleTestNotification = () => {
    window.setTimeout(() => {
      const current = settings.notifications;
      if (current.quietHours && isQuietAt(current.quietFrom, current.quietTo)) {
        toast({
          message: `Quiet hours are on — alerts are paused until ${current.quietTo}.`,
        });
      } else {
        setTestAlertVisible(true);
      }
    }, 150);
  };

  return (
    <Screen width="settings" data-testid="notifications-screen">
      <TopBar onBack={onBack} title="Notifications" />
      <div className={styles.pageStack}>
        <div className={styles.bannerCard}>
          <Mark icon="bell" size="md" tone="attention" />
          <div>
            <div className={styles.bannerTitle}>Stay in the loop</div>
            <p className={styles.bannerBody}>
              OpenCode Desktop can alert you inside the app when work finishes or the agent needs an
              answer. System notifications aren’t available in this desktop build yet.
            </p>
          </div>
        </div>

        <div className={styles.sectionStack}>
          <SectionLabel>Notify me about</SectionLabel>
          <div className={styles.groupCard}>
            <div className={styles.switchCardInner}>
              <Switch
                label="Finished work"
                description="When a reply or run completes."
                checked={notifications.finished}
                onChange={(next) => settings.updateNotifications({ finished: next })}
                data-testid="notification-finished"
              />
            </div>
            <div className={styles.switchCardInner}>
              <Switch
                label="Questions for you"
                description="When the agent asks a question or needs approval."
                checked={notifications.questions}
                onChange={(next) => settings.updateNotifications({ questions: next })}
                data-testid="notification-questions"
              />
            </div>
            <div className={styles.switchCardInner}>
              <Switch
                label="Check in on long work"
                description="A reminder when a run is still working after a while."
                checked={notifications.longWork}
                onChange={(next) => settings.updateNotifications({ longWork: next })}
                data-testid="notification-long-work"
              />
            </div>
            <div className={styles.switchCardInner}>
              <Switch
                label="Quiet hours"
                description="Pause in-app alerts during the hours below."
                checked={notifications.quietHours}
                onChange={(next) => settings.updateNotifications({ quietHours: next })}
                data-testid="notification-quiet-hours"
              />
            </div>
          </div>

          {notifications.quietHours && (
            <div className={styles.sectionStack}>
              <div className={styles.timeGrid}>
                <Field
                  label="From"
                  type="time"
                  value={fromDraft}
                  data-testid="quiet-from"
                  error={formatError ?? undefined}
                  onChange={(event) => handleTimeChange('from', event.target.value)}
                />
                <Field
                  label="To"
                  type="time"
                  value={toDraft}
                  data-testid="quiet-to"
                  helper="Alerts resume after the end time. Overnight ranges wrap past midnight."
                  error={formatError ?? (equalTimes ? 'Choose a different end time.' : undefined)}
                  onChange={(event) => handleTimeChange('to', event.target.value)}
                />
              </div>
              {equalTimes && (
                <p role="alert" className="text-secondary">
                  Quiet hours stay off until the two times differ.
                </p>
              )}
            </div>
          )}

          <div>
            <Button
              variant="tertiary"
              size="md"
              leadingIcon="bell"
              onClick={handleTestNotification}
              data-testid="notification-test"
            >
              Send test notification
            </Button>
            <p className={styles.noteText}>
              This shows an in-app alert only. System notifications aren’t wired in this build, and
              these preferences currently drive in-app alerts only.
            </p>
            <p className={styles.noteText}>
              <Icon name="info" size="inline" /> In-app alerts appear while OpenCode Desktop is open.
            </p>
          </div>
        </div>
      </div>

      {testAlertVisible &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className={styles.alertPortal}>
            <InAppAlert
              tone="attention"
              title="Test notification"
              body="In-app alerts are working."
              onDismiss={() => setTestAlertVisible(false)}
            />
          </div>,
          document.body,
        )}
    </Screen>
  );
}
