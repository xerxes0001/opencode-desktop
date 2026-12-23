import {
  ListRow,
  Mark,
  Notice,
  Screen,
  SectionLabel,
  Segmented,
  Switch,
  TopBar,
} from '../../shared/ui';
import { cn } from '../../shared/utils/cn';
import { useBack } from './hooks';
import styles from './group-d.module.css';

const SPEECH_MODELS = [
  { name: 'Balanced', supporting: 'A balance of speed and accuracy.' },
  { name: 'High accuracy', supporting: 'Slower, more accurate transcription.' },
  { name: 'Compact fallback', supporting: 'Smallest option for slower computers.' },
];

export function VoiceScreen() {
  const onBack = useBack('/settings/app');

  return (
    <Screen width="settings" data-testid="voice-screen">
      <TopBar onBack={onBack} title="Voice typing" />
      <div className={styles.pageStack}>
        <Notice
          tone="info"
          icon="mic"
          title="Voice typing isn’t available on this computer yet"
          data-testid="voice-unavailable"
        >
          The mobile app uses on-device speech models. This desktop build has no speech engine wired,
          so the microphone can’t transcribe your voice yet.
        </Notice>

        <div className={styles.sectionStack}>
          <SectionLabel>Speech model</SectionLabel>
          <div className={styles.stackGap4}>
            {SPEECH_MODELS.map((model) => (
              <button
                key={model.name}
                type="button"
                className={cn(styles.choiceCard, styles.disabledOpacity)}
                aria-checked={false}
                aria-disabled="true"
                role="radio"
                disabled
                data-testid={`voice-model-${model.name.toLowerCase().replace(/\s+/g, '-')}`}
              >
                <span className={styles.choiceTitle}>{model.name}</span>
                <span className={styles.choiceSupporting}>{model.supporting}</span>
              </button>
            ))}
          </div>
          <div className={styles.groupCard}>
            <ListRow
              leading={<Mark icon="download" size="sm" tone="neutral" />}
              title="Models aren’t installed"
              supporting="Downloading isn’t available in this build."
            />
          </div>
        </div>

        <div className={styles.sectionStack}>
          <SectionLabel>Language</SectionLabel>
          <Segmented
            ariaLabel="Language"
            value="auto"
            disabled
            onChange={() => undefined}
            options={[
              { value: 'auto', label: 'Auto detect' },
              { value: 'english', label: 'English' },
              { value: 'arabic', label: 'Arabic' },
              { value: 'app', label: 'Same as the app' },
            ]}
          />
          <div className={cn(styles.groupCard, styles.disabledOpacity)} aria-disabled="true">
            <ListRow
              leading={<Mark icon="globe" size="sm" tone="neutral" />}
              title="More languages"
              supporting="Not available in this build"
              chevron
            />
          </div>
        </div>

        <div className={styles.sectionStack}>
          <SectionLabel>When you stop talking</SectionLabel>
          <div className={cn(styles.groupCard, styles.disabledOpacity)} aria-disabled="true">
            <div className={styles.switchCardInner}>
              <Switch
                label="Stop when I stop talking"
                description="The mobile app stops recording after a short pause."
                checked={false}
                disabled
                onChange={() => undefined}
                data-testid="voice-stop-when-stopped"
              />
            </div>
          </div>
          <Segmented
            ariaLabel="Pause length"
            value="medium"
            disabled
            onChange={() => undefined}
            options={[
              { value: 'short', label: 'Short' },
              { value: 'medium', label: 'Medium' },
              { value: 'long', label: 'Long' },
            ]}
          />
        </div>

        <p className={styles.footerCaption}>
          Voice settings will become available when a desktop speech engine is added.
        </p>
      </div>
    </Screen>
  );
}
