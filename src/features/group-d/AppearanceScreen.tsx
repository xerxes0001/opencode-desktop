import { useState, type ReactNode } from 'react';
import { useSettings, type ColorMode } from '../../shared/state/settings';
import { ALL_THEMES, MAIN_THEMES, type ThemeId } from '../../shared/state/themes';
import { Button, Icon, Mark, Screen, SectionLabel, Sheet, Switch, TopBar, type IconName } from '../../shared/ui';
import { cn } from '../../shared/utils/cn';
import { slugify } from './helpers';
import { useBack } from './hooks';
import styles from './group-d.module.css';

type AppearanceTab = 'colours' | 'style' | 'background' | 'text-motion';

const TABS: Array<{ value: AppearanceTab; label: string }> = [
  { value: 'colours', label: 'Colours' },
  { value: 'style', label: 'Style' },
  { value: 'background', label: 'Background' },
  { value: 'text-motion', label: 'Text & motion' },
];

const MODE_OPTIONS: Array<{ value: ColorMode; label: string; icon: IconName }> = [
  { value: 'auto', label: 'Auto', icon: 'monitor' },
  { value: 'light', label: 'Light', icon: 'sun' },
  { value: 'dark', label: 'Dark', icon: 'moon' },
];

const DEFERRED_STYLES = ['Glass', 'Paper', 'Brutal', 'Signal', 'Soft'];

function Swatch({ theme, mode }: { theme: ThemeId; mode: 'light' | 'dark' }) {
  return (
    <span
      className={styles.swatch}
      data-theme-preview={theme}
      data-mode-preview={mode}
      aria-hidden="true"
    >
      <span className={styles.swatchBarWide} />
      <span className={styles.swatchBarNarrow} />
      <span className={styles.swatchDots}>
        <span className={styles.swatchDotAccent} />
        <span className={styles.swatchDotPartner} />
      </span>
    </span>
  );
}

function ThemeDots({ theme, mode }: { theme: ThemeId; mode: 'light' | 'dark' }) {
  return (
    <span
      className={styles.themeDots}
      data-theme-preview={theme}
      data-mode-preview={mode}
      aria-hidden="true"
    >
      <span className={styles.themeDotSurface} />
      <span className={styles.themeDotAccent} />
      <span className={styles.themeDotPartner} />
    </span>
  );
}

interface LocalSegmentedProps {
  ariaLabel: string;
  value: string;
  options: Array<{ value: string; label: string; icon?: IconName; testid?: string }>;
  onChange: (value: string) => void;
  testid?: string;
}

/** Local segmented control: shared Segmented cannot carry per-option data-testids. */
function LocalSegmented({ ariaLabel, value, options, onChange, testid }: LocalSegmentedProps) {
  return (
    <div className={styles.segmentedLocal} role="radiogroup" aria-label={ariaLabel} data-testid={testid}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          data-testid={option.testid}
          className={styles.segmentedLocalButton}
          onClick={() => onChange(option.value)}
        >
          {option.icon && <Icon name={option.icon} size="inline" />}
          {option.label}
        </button>
      ))}
    </div>
  );
}

function ChoiceCard({
  testid,
  title,
  supporting,
  selected = false,
  disabled = false,
  caption,
  children,
}: {
  testid: string;
  title: string;
  supporting?: string;
  selected?: boolean;
  disabled?: boolean;
  caption?: string;
  children?: ReactNode;
}) {
  return (
    <button
      type="button"
      className={cn(styles.choiceCard, selected && styles.choiceCardSelected, disabled && styles.themeCardDisabled)}
      aria-pressed={selected}
      aria-disabled={disabled || undefined}
      disabled={disabled}
      data-testid={testid}
    >
      <span className={styles.choiceTitleRow}>
        <span className={styles.choiceTitle}>{title}</span>
        {selected && <Icon name="check" size="sm" className={styles.checkIcon} />}
        {disabled && caption && <span className={styles.themeCaption}>{caption}</span>}
      </span>
      {supporting && <span className={styles.choiceSupporting}>{supporting}</span>}
      {children}
    </button>
  );
}

export function AppearanceScreen() {
  const onBack = useBack('/settings/app');
  const settings = useSettings();
  const [tab, setTab] = useState<AppearanceTab>('colours');
  const [themesOpen, setThemesOpen] = useState(false);

  return (
    <Screen width="settings" data-testid="appearance-screen">
      <TopBar onBack={onBack} title="Appearance" />
      <div className={cn(styles.pageStack, styles.pageStackTight)}>
        <div className={styles.sectionStack}>
          <SectionLabel>Preview</SectionLabel>
          <div className={styles.previewCard} aria-hidden="true">
            <div className={styles.previewHead}>
              <Mark icon="bot" size="sm" tone="accent" />
              <span>OpenCode</span>
            </div>
            <p className="text-body">Changes are ready to review.</p>
            <div className={styles.previewBubble}>Run the tests</div>
            <span className={styles.previewChip}>Review changes</span>
          </div>
        </div>

        <div className={styles.tabsRow} role="tablist" aria-label="Appearance sections">
          {TABS.map((entry) => (
            <button
              key={entry.value}
              type="button"
              role="tab"
              aria-selected={tab === entry.value}
              data-testid={`appearance-tab-${entry.value}`}
              className={styles.tabButton}
              onClick={() => setTab(entry.value)}
            >
              {entry.label}
            </button>
          ))}
        </div>

        {tab === 'colours' && (
          <div className={styles.stackGap4} role="tabpanel" aria-label="Colours">
            <div className={styles.sectionStack}>
              <SectionLabel>Mode</SectionLabel>
              <LocalSegmented
                ariaLabel="Mode"
                value={settings.mode}
                onChange={(value) => settings.setMode(value as ColorMode)}
                options={MODE_OPTIONS.map((option) => ({
                  ...option,
                  testid: `appearance-mode-${option.value}`,
                }))}
              />
              <p className="text-secondary">Auto follows this computer’s appearance.</p>
            </div>

            <div className={styles.sectionStack}>
              <SectionLabel>Theme</SectionLabel>
              <div className={styles.themeGrid}>
                {MAIN_THEMES.map((pack) => {
                  const selected = settings.theme === pack.id;
                  return (
                    <button
                      key={pack.id}
                      type="button"
                      className={cn(styles.themeCard, selected && styles.themeCardSelected)}
                      aria-pressed={selected}
                      onClick={() => settings.setTheme(pack.id)}
                      data-testid={`theme-card-${pack.id}`}
                    >
                      <Swatch theme={pack.id} mode={settings.resolvedMode} />
                      <span className={styles.choiceTitleRow}>
                        <span className={styles.themeName}>{pack.label}</span>
                        {selected && <Icon name="check" size="sm" className={styles.checkIcon} />}
                      </span>
                    </button>
                  );
                })}
              </div>
              <Button
                variant="secondary"
                size="lg"
                fullWidth
                onClick={() => setThemesOpen(true)}
                data-testid="appearance-see-all-themes"
              >
                See all {ALL_THEMES.length} themes
              </Button>
            </div>
          </div>
        )}

        {tab === 'style' && (
          <div className={styles.stackGap4} role="tabpanel" aria-label="Style">
            <div className={styles.sectionStack}>
              <SectionLabel>Style</SectionLabel>
              <ChoiceCard
                testid="appearance-style-solid"
                title="Solid"
                supporting="Flat surfaces, clear hairlines, calm Graphite."
                selected
              />
              {DEFERRED_STYLES.map((name) => (
                <ChoiceCard
                  key={name}
                  testid={`appearance-style-${slugify(name)}`}
                  title={name}
                  disabled
                  caption="Not in this build"
                />
              ))}
            </div>
          </div>
        )}

        {tab === 'background' && (
          <div className={styles.stackGap4} role="tabpanel" aria-label="Background">
            <div className={styles.sectionStack}>
              <SectionLabel>Background</SectionLabel>
              <ChoiceCard
                testid="appearance-background-plain"
                title="Plain"
                supporting="Use the theme ground colour."
                selected
              />
              <ChoiceCard
                testid="appearance-background-custom"
                title="Custom background"
                disabled
                caption="Not in this build"
              />
              <p className="text-secondary">Custom backgrounds aren’t available in this build.</p>
            </div>
          </div>
        )}

        {tab === 'text-motion' && (
          <div className={styles.stackGap4} role="tabpanel" aria-label="Text & motion">
            <div className={styles.sectionStack}>
              <SectionLabel>Text size</SectionLabel>
              <LocalSegmented
                ariaLabel="Text size"
                value={settings.textSize}
                onChange={(value) => settings.setTextSize(value === 'large' ? 'large' : 'default')}
                testid="appearance-text-size"
                options={[
                  { value: 'default', label: 'Default', testid: 'appearance-text-size-default' },
                  { value: 'large', label: 'Large', testid: 'appearance-text-size-large' },
                ]}
              />
            </div>
            <div className={styles.sectionStack}>
              <SectionLabel>Motion</SectionLabel>
              <div className={styles.groupCard}>
                <div className={styles.switchCardInner}>
                  <Switch
                    label="Reduce motion"
                    description="Turn off animations and moving indicators in the app."
                    checked={settings.reduceMotion}
                    onChange={(next) => settings.setReduceMotion(next)}
                    data-testid="appearance-reduce-motion"
                  />
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      <Sheet
        open={themesOpen}
        onClose={() => setThemesOpen(false)}
        title="All themes"
        data-testid="appearance-themes-sheet"
        footer={
          <Button variant="secondary" fullWidth onClick={() => setThemesOpen(false)}>
            Close
          </Button>
        }
      >
        <div className={styles.pickerStack}>
          <p className="text-secondary">
            Choose from {ALL_THEMES.length} theme packs. Each includes dark and light palettes and
            applies immediately.
          </p>
          <div className={styles.stackGap2}>
            {ALL_THEMES.map((pack) => {
              const selected = settings.theme === pack.id;
              return (
                <button
                  key={pack.id}
                  type="button"
                  className={cn(styles.themeRow, selected && styles.themeCardSelected)}
                  aria-pressed={selected}
                  onClick={() => {
                    settings.setTheme(pack.id);
                    setThemesOpen(false);
                  }}
                  data-testid={`appearance-theme-row-${pack.id}`}
                >
                  <span className={styles.themeRowLabel}>
                    <ThemeDots theme={pack.id} mode={settings.resolvedMode} />
                    <span className={styles.themeName}>{pack.label}</span>
                  </span>
                  {selected ? (
                    <Icon name="check" size="sm" className={styles.checkIcon} />
                  ) : (
                    <span className={styles.themeCaption}>Preview</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </Sheet>
    </Screen>
  );
}
