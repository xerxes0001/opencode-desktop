import { useEffect } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { refreshApprovals } from '../shared/state/approvals';
import { useConnection } from '../shared/state/connection';
import { Button, Notice } from '../shared/ui';
import styles from './app.module.css';

/**
 * Single centered app frame: persistent connection banners sit above the routed
 * screen so every main screen keeps them visible. Servers/Edit screens own their
 * inline connection notices (per spec A2/A4).
 */
export function AppShell() {
  const navigate = useNavigate();
  const location = useLocation();
  const { profile, status, error, errorDetail, retryNow } = useConnection();

  useEffect(() => {
    if (status === 'online') void refreshApprovals();
  }, [status]);

  const onServersArea =
    location.pathname === '/servers' || location.pathname.startsWith('/servers/');
  const showBanner = Boolean(profile) && !onServersArea;
  const isUnauthorized = status === 'unauthorized';
  const isOffline = status === 'offline';

  return (
    <div className={styles.shell}>
      {showBanner && profile && (isUnauthorized || isOffline) && (
        <div className={styles.bannerArea} data-testid="global-connection-banner">
          {isUnauthorized ? (
            <Notice
              tone="attention"
              title="Server password changed — reconnect"
              message="Enter the current password printed by OpenCode to keep using this server."
              details={errorDetail ?? error ?? undefined}
              action={
                <Button
                  variant="attention"
                  size="sm"
                  onClick={() =>
                    navigate(`/servers/${encodeURIComponent(profile.id)}?focus=password`)
                  }
                  data-testid="banner-update-password"
                >
                  Update password
                </Button>
              }
            />
          ) : (
            <Notice
              tone="attention"
              title={`Can’t reach ${profile.name}.`}
              message={
                error ??
                'The server may be asleep, or the address may have changed. Your saved work stays here.'
              }
              details={errorDetail ?? undefined}
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    typeof retryNow === 'function' ? retryNow() : undefined
                  }
                  data-testid="banner-retry"
                >
                  Retry
                </Button>
              }
            />
          )}
        </div>
      )}
      <div className={styles.routeArea}>
        <Outlet />
      </div>
    </div>
  );
}
