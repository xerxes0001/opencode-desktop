import { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  getBrowserNotificationPermission,
  requestBrowserNotificationPermission,
  type BrowserNotificationPermission,
} from '../../shared/notifications';
import { useSettings } from '../../shared/state/settings';
import { toast } from '../../shared/state/toast';
import { Button, Field, Icon, InAppAlert, Mark, Screen, SectionLabel, Switch, TopBar } from '../../shared/ui';
import { isQuietAt, isValidTimeString } from './helpers';
import { useBack } from './hooks';
import styles from './group-d.module.css';

function permissionStatusCopy(
  permission: BrowserNotificationPermission,
  requested: boolean,
): string {
  switch (permission) {
    case 'granted':
      return 'Browser notifications are on. OpenCode can alert you when this tab isn’t focused.';
    case 'denied':
      return 'Browser notifications are blocked. Allow them in your browser settings if you change your mind; in-app alerts still work.';
    case 'unsupported':
      return 'This browser doesn’t support system notifications. In-app alerts still work.';
    case 'default':
    default:
      return requested
        ? 'Browser notification permission wasn’t granted. In-app alerts still work.'
        : 'Allow browser notifications to get alerts when this tab isn’t focused.';
  }
}

export function NotificationsScreen() {
  const onBack = useBack('/settings/app');
  const settings = useSettings();
  const notifications = settings.notifications;

  const [fromDraft, setFromDraft] = useState(notifications.quietFrom);
  const [toDraft, setToDraft] = useState(notifications.quietTo);
  const [formatError, setFormatError] = useState<string | null>(null);
  const [testAlertVisible, setTestAlertVisible] = useState(false);
  const [permission, setPermission] = useState<BrowserNotificationPermission>(() =>
    getBrowserNotificationPermission(),
  );
  const [requestingPermission, setRequestingPermission] = useState(false);
  const [permissionRequested, setPermissionRequested] = useState(false);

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

  const handleEnableSystemNotifications = async () => {
    if (permission !== 'default' || requestingPermission || permissionRequested) return;
    setRequestingPermission(true);
    const result = await requestBrowserNotificationPermission();
    setPermission(result);
    setPermissionRequested(true);
    setRequestingPermission(false);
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
              OpenCode Desktop can alert you when work finishes, the agent needs an answer, or a run
              fails. Browser notifications reach you while this tab isn’t focused once you allow
              them here; in-app alerts keep working either way.
            </p>
          </div>
        </div>

        <div className={styles.sectionStack}>
          <SectionLabel>Browser notifications</SectionLabel>
          <div className={styles.groupCard} data-testid="notification-permission">
            <div className={styles.switchCardInner}>
              <p className={styles.noteText} data-testid="notification-permission-status">
                {permissionStatusCopy(permission, permissionRequested)}
              </p>
              {permission === 'default' && !permissionRequested && (
                <div className={styles.inlineActions}>
                  <Button
                    variant="secondary"
                    size="md"
                    leadingIcon="bell"
                    loading={requestingPermission}
                    disabled={requestingPermission}
                    onClick={() => void handleEnableSystemNotifications()}
                    data-testid="notification-enable-os"
                  >
                    Enable browser notifications
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className={styles.sectionStack}>
          <SectionLabel>Notify me about</SectionLabel>
          <div className={styles.groupCard}>
            <div className={styles.switchCardInner}>
              <Switch
                label="Finished work"
                description="When a reply or run completes or fails."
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
                description="Pause alerts during the hours below."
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
              This shows an in-app test alert. Browser notifications use the permission above and
              appear when this tab isn’t focused.
            </p>
            <p className={styles.noteText}>
              <Icon name="info" size="inline" /> In-app alerts still appear while OpenCode Desktop is
              open, even if browser notifications are blocked.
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
