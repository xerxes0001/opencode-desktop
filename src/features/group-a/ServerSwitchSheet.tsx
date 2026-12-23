import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { probeInfo } from '../../shared/api';
import type { ServerProfile } from '../../shared/api/types';
import { safeOriginDisplay } from '../../shared/api/url';
import { getPasswordForProfile, setActiveProfile, useConnection } from '../../shared/state/connection';
import { toast } from '../../shared/state/toast';
import { Button, Icon, Mark, Notice, Sheet, Spinner } from '../../shared/ui';
import styles from './group-a.module.css';
import { manualProbeVerdict } from './utils';

export interface ServerSwitchSheetProps {
  open: boolean;
  onClose: () => void;
  onSwitched?: (profile: ServerProfile) => void;
}

export function ServerSwitchSheet({ open, onClose, onSwitched }: ServerSwitchSheetProps) {
  const navigate = useNavigate();
  const { profiles, activeProfileId, status } = useConnection();
  const [probingId, setProbingId] = useState<string | null>(null);
  const [error, setError] = useState<{ message: string; profileId: string } | null>(null);

  const close = () => {
    setError(null);
    setProbingId(null);
    onClose();
  };

  const handleSelect = async (profile: ServerProfile) => {
    if (profile.id === activeProfileId || probingId) return;
    setError(null);
    setProbingId(profile.id);
    const password = getPasswordForProfile(profile.id) ?? '';
    try {
      await probeInfo(profile.url, profile.username, password);
      setActiveProfile(profile.id);
      setProbingId(null);
      onClose();
      onSwitched?.(profile);
      toast({ message: `Connected to ${profile.name}`, tone: 'success' });
    } catch (err) {
      const verdict = manualProbeVerdict(err, !password);
      setError({ message: verdict.message, profileId: profile.id });
      setProbingId(null);
    }
  };

  const statusLabel = (profile: ServerProfile): string => {
    if (probingId === profile.id) return 'Checking…';
    if (profile.id !== activeProfileId) return 'Not checked';
    if (status === 'online') return 'Connected';
    if (status === 'offline' || status === 'unauthorized') return 'Offline';
    return 'Not checked';
  };

  return (
    <Sheet
      open={open}
      onClose={close}
      title="Servers"
      data-testid="server-switch-sheet"
      footer={
        <Button
          variant="ghost"
          onClick={() => {
            close();
            navigate('/servers');
          }}
        >
          Add or manage servers
        </Button>
      }
    >
      <div className={styles.stackTight}>
        {error && (
          <Notice
            tone="attention"
            title={error.message}
            action={
              <Button
                variant="tertiary"
                size="sm"
                onClick={() => {
                  close();
                  navigate(`/servers/${encodeURIComponent(error.profileId)}`);
                }}
              >
                Edit server
              </Button>
            }
          />
        )}
        {profiles.map((profile) => {
          const isActive = profile.id === activeProfileId;
          return (
            <button
              key={profile.id}
              type="button"
              className={styles.switchSheetRow}
              onClick={() => void handleSelect(profile)}
              disabled={probingId !== null}
              aria-label={`${profile.name}, ${safeOriginDisplay(profile.url)}, ${statusLabel(profile)}${isActive ? ', active' : ''}`}
              data-testid={`server-switch-row-${profile.id}`}
            >
              <Mark icon="server" tone={isActive ? 'accent' : 'neutral'} />
              <span className={styles.rowTexts}>
                <span className={styles.rowTitleLine}>
                  <span className={styles.choiceTitle + ' ' + styles.truncate}>{profile.name}</span>
                  {isActive && (
                    <span className={styles.accentIcon} aria-hidden="true">
                      <Icon name="check" size="inline" />
                    </span>
                  )}
                </span>
                <span className={styles.secondaryText + ' ' + styles.truncate}>
                  {safeOriginDisplay(profile.url)} · {statusLabel(profile)}
                </span>
              </span>
              {probingId === profile.id ? (
                <Spinner size={18} />
              ) : (
                <span
                  className={
                    styles.statusDot +
                    ' ' +
                    (isActive && status === 'online'
                      ? styles.dotOnline
                      : isActive && (status === 'offline' || status === 'unauthorized')
                        ? styles.dotOffline
                        : styles.dotIdle)
                  }
                  aria-hidden="true"
                />
              )}
            </button>
          );
        })}
        {profiles.length === 0 && (
          <p className={styles.secondaryText}>No servers yet.</p>
        )}
      </div>
    </Sheet>
  );
}
