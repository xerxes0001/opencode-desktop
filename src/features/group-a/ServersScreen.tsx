import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { ServerProfile } from '../../shared/api/types';
import { safeOriginDisplay } from '../../shared/api/url';
import { useConnection } from '../../shared/state/connection';
import { Button, Chip, Dialog, EmptyState, Icon, IconButton, Mark, Menu, Notice, Screen, TopBar } from '../../shared/ui';
import styles from './group-a.module.css';
import { safeNextFrom, useBack } from './utils';

export function ServersScreen() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { profiles, activeProfileId, profile, status, error, errorDetail, retryNow, setActiveProfile, removeProfile } =
    useConnection();
  const goBack = useBack('/home');
  const [menuForId, setMenuForId] = useState<string | null>(null);
  const [removeTarget, setRemoveTarget] = useState<ServerProfile | null>(null);

  const next = safeNextFrom(searchParams);
  const addPath = next ? `/servers/new?next=${encodeURIComponent(next)}` : '/servers/new';

  const statusLabel = (p: ServerProfile): string => {
    if (p.id !== activeProfileId) return 'Not checked';
    if (status === 'online') return 'Connected';
    if (status === 'offline' || status === 'unauthorized') return 'Offline';
    return 'Not checked';
  };

  const handleSelect = (p: ServerProfile) => {
    setActiveProfile(p.id);
    navigate('/home');
  };

  const handleConfirmRemove = () => {
    if (!removeTarget) return;
    const wasOnly = profiles.length <= 1;
    const id = removeTarget.id;
    setRemoveTarget(null);
    removeProfile(id);
    if (wasOnly) navigate('/welcome', { replace: true });
  };

  const showUnauthorized = Boolean(profile) && status === 'unauthorized';
  const showOffline = Boolean(profile) && status === 'offline';

  return (
    <Screen width="reading" scroll={false}>
      <div className={styles.fillRoot}>
        <TopBar
          title="Servers"
          {...(profiles.length > 0 ? { onBack: goBack } : {})}
        />
        <div className={styles.scrollArea}>
          <div className={styles.stack}>
            {showUnauthorized && profile && (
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
                  >
                    Update password
                  </Button>
                }
              />
            )}
            {showOffline && profile && (
              <Notice
                tone="attention"
                title={`Can’t reach ${profile.name}.`}
                message={error ?? 'The server may be asleep, or the address may have changed. Your saved work stays here.'}
                details={errorDetail ?? undefined}
                action={
                  <Button variant="secondary" size="sm" onClick={() => retryNow()}>
                    Retry
                  </Button>
                }
              />
            )}

            {profiles.length === 0 ? (
              <div data-testid="servers-list">
                <EmptyState
                  icon="server"
                  title="No servers yet"
                  body="Add the address and password printed by OpenCode on your computer."
                  action={
                    <Button
                      variant="primary"
                      leadingIcon="plus"
                      data-testid="server-add"
                      onClick={() => navigate(addPath)}
                    >
                      Add server
                    </Button>
                  }
                />
              </div>
            ) : (
              <div className={styles.listCard} data-testid="servers-list">
                {profiles.map((p) => {
                  const isActive = p.id === activeProfileId;
                  return (
                    <div key={p.id} className={styles.serverRowWrap}>
                      <button
                        type="button"
                        className={styles.serverRowMain}
                        onClick={() => handleSelect(p)}
                        aria-label={`${p.name}, ${safeOriginDisplay(p.url)}, ${statusLabel(p)}${isActive ? ', active' : ''}`}
                        data-testid={`server-row-${p.id}`}
                      >
                        <Mark icon="server" tone={isActive ? 'accent' : 'neutral'} />
                        <span className={styles.rowTexts}>
                          <span className={styles.rowTitleLine}>
                            <span className={styles.choiceTitle + ' ' + styles.truncate}>{p.name}</span>
                            {isActive && (
                              <Chip tone="accent" icon="check">
                                Active
                              </Chip>
                            )}
                          </span>
                          <span className={styles.secondaryText + ' ' + styles.truncate}>
                            {safeOriginDisplay(p.url)} · {statusLabel(p)}
                          </span>
                        </span>
                        {isActive && (
                          <span className={styles.accentIcon} aria-hidden="true">
                            <Icon name="check" size="sm" />
                          </span>
                        )}
                      </button>
                      <Menu
                        open={menuForId === p.id}
                        onClose={() => setMenuForId(null)}
                        ariaLabel={`Actions for ${p.name}`}
                        items={[
                          {
                            label: 'Edit',
                            icon: 'pencil',
                            onSelect: () =>
                              navigate(`/servers/${encodeURIComponent(p.id)}`),
                          },
                          {
                            label: 'Remove',
                            icon: 'trash',
                            tone: 'attention',
                            onSelect: () => setRemoveTarget(p),
                          },
                        ]}
                      >
                        <IconButton
                          icon="ellipsis"
                          aria-label={`More actions for ${p.name}`}
                          onClick={() => setMenuForId(menuForId === p.id ? null : p.id)}
                        />
                      </Menu>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {profiles.length > 0 && (
          <div className={styles.pinnedFooter}>
            <Button
              variant="primary"
              size="lg"
              fullWidth
              leadingIcon="plus"
              data-testid="server-add"
              onClick={() => navigate(addPath)}
            >
              Add server
            </Button>
          </div>
        )}
      </div>

      <Dialog
        open={removeTarget !== null}
        onClose={() => setRemoveTarget(null)}
        title={removeTarget ? `Remove ${removeTarget.name}?` : 'Remove server?'}
        description="This forgets the saved address and password on this computer."
        footer={
          <>
            <Button variant="ghost" onClick={() => setRemoveTarget(null)}>
              Cancel
            </Button>
            <Button variant="attentionFill" data-testid="server-remove-confirm" onClick={handleConfirmRemove}>
              Remove
            </Button>
          </>
        }
      />
    </Screen>
  );
}
