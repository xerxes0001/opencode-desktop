import {
  useEffect,
  useId,
  useRef,
  useState,
  type ClipboardEvent,
} from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { probeInfo } from '../../shared/api';
import { errorDetails } from '../../shared/api/errors';
import {
  looksLikePairingPayload,
  pairingSuggestedName,
  parsePairingPayload,
  probePairing,
  type PairingPayload,
  type PairingSelection,
} from '../../shared/api/pairing';
import type { ServerInfo } from '../../shared/api/types';
import {
  needsCleartextConsent,
  normalizeServerUrl,
  suggestProfileName,
} from '../../shared/api/url';
import {
  getPasswordForProfile,
  hasPasswordForProfile,
  useConnection,
} from '../../shared/state/connection';
import { useSettings } from '../../shared/state/settings';
import {
  Button,
  Card,
  Dialog,
  EmptyState,
  Field,
  IconButton,
  Notice,
  Screen,
  Switch,
  TextArea,
  TopBar,
} from '../../shared/ui';
import styles from './group-a.module.css';
import {
  cleanPastedPassword,
  manualProbeVerdict,
  pairingVerdictLabel,
  readClipboardText,
  safeNextFrom,
  useBack,
} from './utils';

interface VerdictState {
  tone: 'success' | 'attention';
  title: string;
  message?: string;
  details?: string;
}

function tryNormalize(raw: string): string | null {
  try {
    return normalizeServerUrl(raw);
  } catch {
    return null;
  }
}

function ServerEditor({ mode }: { mode: 'add' | 'edit' }) {
  const isEdit = mode === 'edit';
  const navigate = useNavigate();
  const params = useParams();
  const [searchParams] = useSearchParams();
  const conn = useConnection();
  const settings = useSettings();
  const rememberPasswordId = useId();
  const rememberPasswordNoteId = `${rememberPasswordId}-note`;
  const { profiles, profile: activeProfile, status, errorDetail, error: connError, retryNow } = conn;
  const goBackToServers = useBack('/servers');
  const goBackAdd = useBack(profiles.length > 0 ? '/servers' : '/welcome');

  const profileId = isEdit ? params.id : undefined;
  const existing = isEdit ? profiles.find((p) => p.id === profileId) ?? null : null;
  const next = safeNextFrom(searchParams);
  const focusPasswordParam = searchParams.get('focus') === 'password';

  // Manual form state
  const [name, setName] = useState(existing?.name ?? '');
  const [address, setAddress] = useState(existing?.url ?? '');
  const [username, setUsername] = useState(existing?.username ?? 'opencode');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [replaceMode, setReplaceMode] = useState(isEdit && focusPasswordParam);
  const [cleartextAllowed, setCleartextAllowed] = useState(false);
  const [addressError, setAddressError] = useState<string | undefined>(undefined);
  const [verdict, setVerdict] = useState<VerdictState | null>(null);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showSaveWithoutTesting, setShowSaveWithoutTesting] = useState(false);
  const [saveError, setSaveError] = useState<{ message: string; details?: string } | null>(null);
  const [removeOpen, setRemoveOpen] = useState(false);
  const passwordRef = useRef<HTMLInputElement | null>(null);
  const pairingRef = useRef<HTMLTextAreaElement | null>(null);

  // Pairing state (add mode only; password kept memory-only in state)
  const [formMode, setFormMode] = useState<'pairing' | 'manual'>(isEdit ? 'manual' : 'pairing');
  const [pairingText, setPairingText] = useState('');
  const [showPairingField, setShowPairingField] = useState(false);
  const [pairingError, setPairingError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [pairingPayload, setPairingPayload] = useState<PairingPayload | null>(null);
  const [selection, setSelection] = useState<PairingSelection | null>(null);
  const [pairingName, setPairingName] = useState('');
  const [pairingConsent, setPairingConsent] = useState(false);
  const [consentAttempted, setConsentAttempted] = useState(false);
  const [lastHeld, setLastHeld] = useState<string[]>([]);
  const [savingPairing, setSavingPairing] = useState(false);

  const normalizedAddress = tryNormalize(address);
  const needsConsentManual = Boolean(
    normalizedAddress && needsCleartextConsent(normalizedAddress),
  );
  const savedPasswordExists = isEdit && existing ? hasPasswordForProfile(existing.id) : false;

  // Keep credential inputs out of serialized DOM markup (no value attribute reflections).
  const writePassword = (next: string) => {
    setPassword(next);
    if (passwordRef.current) passwordRef.current.value = next;
  };
  const writePairingText = (next: string) => {
    setPairingText(next);
    if (pairingRef.current) pairingRef.current.value = next;
  };

  useEffect(() => {
    if (showPairingField) pairingRef.current?.focus();
  }, [showPairingField]);

  useEffect(() => {
    if (isEdit && focusPasswordParam && replaceMode) {
      const t = setTimeout(() => passwordRef.current?.focus(), 0);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [isEdit, focusPasswordParam, replaceMode]);

  const focusPasswordField = (selectText = false) => {
    const t = setTimeout(() => {
      passwordRef.current?.focus();
      if (selectText) passwordRef.current?.select();
    }, 0);
    return t;
  };

  // ---------- manual probe / save ----------

  const passwordForProbe = (): string => {
    if (!isEdit) return password;
    if (replaceMode && password) return password;
    return (existing ? getPasswordForProfile(existing.id) : null) ?? '';
  };

  const validateManual = (): string | null => {
    setSaveError(null);
    let origin: string | null;
    try {
      origin = normalizeServerUrl(address);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Enter a valid http:// or https:// address.';
      setAddressError(message);
      setVerdict({ tone: 'attention', title: message });
      setShowSaveWithoutTesting(false);
      return null;
    }
    setAddressError(undefined);
    if (needsCleartextConsent(origin) && !cleartextAllowed) {
      setVerdict({
        tone: 'attention',
        title: 'This connection isn’t encrypted.',
        message: 'Allow the unencrypted connection to continue.',
      });
      setShowSaveWithoutTesting(false);
      return null;
    }
    return origin;
  };

  const runManualProbe = async (origin: string): Promise<ServerInfo | null> => {
    const pw = passwordForProbe();
    setTesting(true);
    setVerdict(null);
    try {
      const info = await probeInfo(origin, username.trim() || 'opencode', pw);
      const product =
        typeof (info as unknown as Record<string, unknown>).name === 'string'
          ? ((info as unknown as Record<string, unknown>).name as string)
          : null;
      setVerdict({
        tone: 'success',
        title: `Connected · OpenCode 2 · v${info.version}`,
        message: `${product ? `${product}. ` : ''}This computer will use ${origin}.`,
      });
      setShowSaveWithoutTesting(false);
      return info;
    } catch (err) {
      const v = manualProbeVerdict(err, !pw);
      setVerdict({ tone: 'attention', title: v.message, details: v.details });
      setShowSaveWithoutTesting(true);
      if (v.focusPassword) focusPasswordField(v.selectPassword);
      return null;
    } finally {
      setTesting(false);
    }
  };

  const saveNow = (origin: string, newPassword: string | undefined): boolean => {
    try {
      if (!isEdit) {
        conn.addProfile({
          name: name.trim() || suggestProfileName(origin),
          url: origin,
          username: username.trim() || 'opencode',
          password: password,
          activate: true,
        });
        writePassword('');
        navigate(next ?? '/home', { replace: true });
        return true;
      }
      if (!existing) return false;
      conn.updateProfile(
        existing.id,
        {
          name: name.trim() || existing.name,
          url: origin,
          username: username.trim() || 'opencode',
        },
        newPassword,
      );
      writePassword('');
      return true;
    } catch (err) {
      setSaveError({
        message: "Couldn’t save this server on this computer.",
        details: errorDetails(err),
      });
      return false;
    }
  };

  const handleTestManual = async () => {
    const origin = validateManual();
    if (!origin) return;
    await runManualProbe(origin);
  };

  const handleSaveManual = async () => {
    if (saving || testing) return;
    const origin = validateManual();
    if (!origin) return;
    const usernameNorm = username.trim() || 'opencode';
    const newPassword = isEdit && replaceMode && password ? password : undefined;

    let needsProbe: boolean;
    if (!isEdit) needsProbe = true;
    else if (!existing) needsProbe = true;
    else {
      needsProbe =
        origin !== existing.url || usernameNorm !== existing.username || newPassword !== undefined;
    }

    if (needsProbe) {
      const info = await runManualProbe(origin);
      if (!info) return;
    }
    setSaving(true);
    try {
      const ok = saveNow(origin, isEdit ? newPassword : undefined);
      if (ok && isEdit) goBackToServers();
    } finally {
      setSaving(false);
    }
  };

  const handleSaveWithoutTesting = () => {
    const origin = validateManual();
    if (!origin) return;
    const newPassword = isEdit && replaceMode && password ? password : undefined;
    setSaving(true);
    try {
      const ok = saveNow(origin, isEdit ? newPassword : undefined);
      if (ok && isEdit) goBackToServers();
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmRemove = () => {
    if (!existing) return;
    const wasOnly = profiles.length <= 1;
    setRemoveOpen(false);
    conn.removeProfile(existing.id);
    navigate(wasOnly ? '/welcome' : '/servers', { replace: true });
  };

  // ---------- password helpers ----------

  const handlePastePasswordButton = async () => {
    const text = await readClipboardText();
    if (text) writePassword(cleanPastedPassword(text));
    passwordRef.current?.focus();
  };

  const handlePasswordPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const text = event.clipboardData?.getData('text');
    if (!text) return;
    event.preventDefault();
    writePassword(cleanPastedPassword(text));
  };

  const revealReplacePassword = () => {
    setReplaceMode(true);
    focusPasswordField(false);
  };

  // ---------- pairing ----------

  const runPairingProbe = async (
    payload: PairingPayload,
    confirmedCleartext: Iterable<string>,
  ) => {
    setChecking(true);
    setPairingError(null);
    try {
      const result = await probePairing(payload, { confirmedCleartext });
      setSelection(result);
      setLastHeld(result.heldForConsent);
      if (result.chosen) {
        setPairingName(pairingSuggestedName(payload, result.chosen.origin));
      }
      return result;
    } catch {
      setPairingError("Couldn't reach any address in this code.");
      setSelection(null);
      return null;
    } finally {
      setChecking(false);
    }
  };

  const parseAndProbe = async (raw: string, confirmedCleartext: Iterable<string> = []) => {
    writePairingText('');
    const parsed = parsePairingPayload(raw);
    if (!parsed.ok) {
      setPairingError(parsed.message);
      setSelection(null);
      setPairingPayload(null);
      return;
    }
    setPairingPayload(parsed.payload);
    setPairingConsent(false);
    setConsentAttempted(false);
    await runPairingProbe(parsed.payload, confirmedCleartext);
  };

  const handlePastePairingButton = async () => {
    const text = await readClipboardText();
    if (!text) {
      setShowPairingField(true);
      return;
    }
    void parseAndProbe(text);
  };

  const handlePairingFieldPaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const text = event.clipboardData?.getData('text');
    if (!text) return;
    event.preventDefault();
    void parseAndProbe(text);
  };

  const handleRetryPairing = async () => {
    if (!pairingPayload) return;
    const confirmed = pairingConsent ? lastHeld : [];
    if (pairingConsent) setConsentAttempted(true);
    await runPairingProbe(pairingPayload, confirmed);
  };

  const resetPairing = () => {
    setPairingPayload(null);
    setSelection(null);
    setPairingError(null);
    writePairingText('');
    setPairingConsent(false);
    setConsentAttempted(false);
    setLastHeld([]);
    setShowPairingField(true);
  };

  const handleSavePairing = () => {
    if (!pairingPayload || !selection?.chosen || savingPairing) return;
    setSavingPairing(true);
    try {
      conn.addProfile({
        name: pairingName.trim() || suggestProfileName(selection.chosen.origin, pairingPayload.hostname),
        url: selection.chosen.origin,
        username: pairingPayload.username,
        password: pairingPayload.password,
        activate: true,
      });
      setPairingPayload(null);
      setSelection(null);
      navigate(next ?? '/home', { replace: true });
    } catch (err) {
      setSaveError({
        message: "Couldn’t save this server on this computer.",
        details: errorDetails(err),
      });
    } finally {
      setSavingPairing(false);
    }
  };

  const handleAddressPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const text = event.clipboardData?.getData('text') ?? '';
    if (!looksLikePairingPayload(text)) return;
    event.preventDefault();
    setAddress('');
    setFormMode('pairing');
    void parseAndProbe(text);
  };

  // ---------- render helpers ----------

  const renderPasswordField = () => (
    <Field
      ref={passwordRef}
      label="Password"
      helper="Printed by OpenCode when it starts. It changes on restart unless OPENCODE_PASSWORD is set."
      type={showPassword ? 'text' : 'password'}
      autoComplete="off"
      spellCheck={false}
      mono={showPassword}
      onChange={(e) => setPassword(e.target.value)}
      onPaste={handlePasswordPaste}
      disabled={testing || saving}
      placeholder="Server password"
      data-testid="server-password-field"
      suffix={
        <>
          <IconButton
            icon="clipboardPaste"
            aria-label="Paste server password"
            data-testid="server-password-paste"
            onClick={() => void handlePastePasswordButton()}
            disabled={testing || saving}
          />
          <IconButton
            icon={showPassword ? 'eyeOff' : 'eye'}
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            data-testid="server-password-visibility"
            onClick={() => setShowPassword((v) => !v)}
            disabled={testing || saving}
          />
        </>
      }
    />
  );

  if (isEdit && !existing) {
    return (
      <Screen width="reading">
        <TopBar title="Edit server" onBack={goBackToServers} />
        <EmptyState
          icon="server"
          title="Server not found"
          body="This server profile isn’t on this computer."
          action={
            <Button variant="primary" onClick={() => navigate('/servers')}>
              Back to servers
            </Button>
          }
        />
      </Screen>
    );
  }

  const isActiveExisting = Boolean(isEdit && existing && activeProfile?.id === existing.id);
  const heldOrigins = selection?.heldForConsent ?? [];
  const pairingChosen = selection?.chosen ?? null;
  const showPairingFailure =
    Boolean(selection && !pairingChosen && pairingPayload) &&
    (heldOrigins.length === 0 || consentAttempted);
  const showPairingConsent =
    Boolean(selection && !pairingChosen && heldOrigins.length > 0 && !consentAttempted);

  const primaryLabel = isEdit ? 'Save changes' : 'Save and connect';
  const primaryLoading = isEdit ? saving : formMode === 'pairing' ? savingPairing : saving;
  const primaryOnClick = () => {
    if (!isEdit && formMode === 'pairing') handleSavePairing();
    else void handleSaveManual();
  };
  const primaryDisabled = !isEdit && formMode === 'pairing' ? !pairingChosen : false;

  return (
    <Screen width="reading" scroll={false}>
      <div className={styles.fillRoot}>
        <TopBar
          title={isEdit ? 'Edit server' : 'Add server'}
          onBack={isEdit ? goBackToServers : goBackAdd}
        />
        <div className={styles.scrollArea}>
          <div className={styles.stack}>
            {isEdit && isActiveExisting && status === 'unauthorized' && (
              <Notice
                tone="attention"
                title="Server password changed — reconnect"
                message="Enter the current password printed by OpenCode, then save."
                details={errorDetail ?? connError ?? undefined}
              />
            )}
            {isEdit && isActiveExisting && status === 'offline' && (
              <Notice
                tone="attention"
                title={`Can’t reach ${existing?.name ?? 'this server'}.`}
                message={connError ?? undefined}
                details={errorDetail ?? undefined}
                action={
                  <Button variant="secondary" size="sm" onClick={() => retryNow()}>
                    Retry
                  </Button>
                }
              />
            )}

            {!isEdit && formMode === 'pairing' && (
              <Card variant="surface2">
                <div className={styles.pairingBlock}>
                  <div className={styles.stackTight}>
                    <h2 className={styles.choiceTitle}>Pair with OpenCode</h2>
                    <p className={styles.secondaryText}>
                      On your computer, run <code className={styles.inlineMono}>opencode2 pair</code>{' '}
                      and paste what it prints.
                    </p>
                  </div>

                  <div className={styles.linkRow}>
                    <Button
                      variant="secondary"
                      leadingIcon="clipboardPaste"
                      data-testid="server-pairing-paste"
                      loading={checking}
                      onClick={() => void handlePastePairingButton()}
                    >
                      Paste pairing code
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setShowPairingField((v) => !v)}
                    >
                      Paste code manually
                    </Button>
                  </div>

                  {showPairingField && (
                    <>
                      <TextArea
                        ref={pairingRef}
                        label="Pairing code"
                        helper="Paste the pairing code here."
                        onChange={(e) => setPairingText(e.target.value)}
                        onPaste={handlePairingFieldPaste}
                        mono
                        rows={4}
                        data-testid="server-pairing-input"
                      />
                      <div className={styles.linkRow}>
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={!pairingText.trim() || checking}
                          onClick={() => void parseAndProbe(pairingText)}
                        >
                          Check pairing code
                        </Button>
                      </div>
                    </>
                  )}

                  {pairingError && (
                    <Notice
                      tone="attention"
                      message={pairingError}
                      data-testid="server-pairing-notice"
                    />
                  )}

                  {checking && (
                    <Notice tone="progress" title="Checking addresses…" />
                  )}

                  {selection && pairingChosen && !checking && (
                    <div className={styles.stackTight}>
                      <div data-testid="server-probe-verdict">
                        <Notice
                          tone="success"
                          title={`Connected to ${pairingChosen.origin}`}
                          message={`OpenCode 2 · v${pairingChosen.info.version}`}
                        />
                      </div>
                      {selection.outcomes.some((o) => o.verdict === 'skipped') && (
                        <p className={styles.secondaryText}>
                          Skipped:{' '}
                          {selection.outcomes
                            .filter((o) => o.verdict === 'skipped')
                            .map((o) => o.display)
                            .join(', ')}
                        </p>
                      )}
                      <Field
                        label="Name"
                        value={pairingName}
                        onChange={(e) => setPairingName(e.target.value)}
                        data-testid="server-name-field"
                        autoComplete="off"
                      />
                    </div>
                  )}

                  {selection && !checking && showPairingConsent && (
                    <div className={styles.stackTight}>
                      <Notice
                        tone="attention"
                        title="This connection isn’t encrypted."
                        message="Anyone on this network could read your password and conversations. Use HTTPS, or allow this unencrypted connection for this computer."
                      />
                      <Switch
                        checked={pairingConsent}
                        onChange={setPairingConsent}
                        label="Allow unencrypted connection"
                        data-testid="server-cleartext-toggle"
                      />
                      <ul className={styles.candidateList}>
                        {selection.outcomes.map((o, i) => (
                          <li key={`${o.rawUrl}-${i}`} className={styles.candidateRow}>
                            <span className={styles.monoText + ' ' + styles.truncate}>{o.display}</span>
                            <span className={styles.secondaryText}>{pairingVerdictLabel(o)}</span>
                          </li>
                        ))}
                      </ul>
                      <div className={styles.linkRow}>
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={!pairingConsent}
                          onClick={() => void handleRetryPairing()}
                        >
                          Try again
                        </Button>
                        <Button variant="ghost" size="sm" onClick={resetPairing}>
                          Paste another code
                        </Button>
                      </div>
                    </div>
                  )}

                  {selection && !checking && showPairingFailure && (
                    <div className={styles.stackTight}>
                      <div data-testid="server-pairing-failure">
                        <Notice tone="attention" title="Couldn’t reach any address in this code." />
                      </div>
                      <ul className={styles.candidateList}>
                        {selection.outcomes.map((o, i) => (
                          <li key={`${o.rawUrl}-${i}`} className={styles.candidateRow}>
                            <span className={styles.monoText + ' ' + styles.truncate}>{o.display}</span>
                            <span className={styles.secondaryText}>{pairingVerdictLabel(o)}</span>
                          </li>
                        ))}
                      </ul>
                      <div className={styles.linkRow}>
                        <Button variant="secondary" size="sm" onClick={() => void handleRetryPairing()}>
                          Try again
                        </Button>
                        <Button variant="ghost" size="sm" onClick={resetPairing}>
                          Paste another code
                        </Button>
                      </div>
                    </div>
                  )}

                  <div className={styles.linkRow}>
                    <Button
                      variant="tertiary"
                      size="sm"
                      onClick={() => setFormMode('manual')}
                    >
                      Enter address by hand
                    </Button>
                  </div>
                </div>
              </Card>
            )}

            {(isEdit || formMode === 'manual') && (
              <div className={styles.stack}>
                {!isEdit && (
                  <div className={styles.linkRow}>
                    <Button variant="tertiary" size="sm" onClick={() => setFormMode('pairing')}>
                      Pair with a code instead
                    </Button>
                  </div>
                )}

                <Field
                  label="Name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Computer"
                  autoComplete="off"
                  data-testid="server-name-field"
                />
                <Field
                  label="Server address"
                  helper="The address OpenCode prints when it starts."
                  value={address}
                  onChange={(e) => {
                    setAddress(e.target.value);
                    if (addressError) setAddressError(undefined);
                  }}
                  onPaste={isEdit ? undefined : handleAddressPaste}
                  placeholder="http://127.0.0.1:4097"
                  autoComplete="off"
                  spellCheck={false}
                  mono={false}
                  error={addressError}
                  data-testid="server-address-field"
                />
                <Field
                  label="Username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoComplete="off"
                  data-testid="server-username-field"
                />

                {isEdit && !replaceMode ? (
                  <div className={styles.stackTight}>
                    <span className={styles.fieldLabelLike}>Password</span>
                    <div className={styles.savedPasswordRow}>
                      <span className={styles.savedPasswordLabel}>
                        {savedPasswordExists ? 'Saved · Replace' : 'No password saved'}
                      </span>
                      <Button variant="secondary" size="sm" onClick={revealReplacePassword}>
                        {savedPasswordExists ? 'Replace password' : 'Add password'}
                      </Button>
                    </div>
                    <span className={styles.secondaryText}>
                      Printed by OpenCode when it starts. It changes on restart unless
                      OPENCODE_PASSWORD is set.
                    </span>
                  </div>
                ) : (
                  <div className={styles.stackTight}>
                    {renderPasswordField()}
                    {isEdit && (
                      <div className={styles.linkRow}>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            writePassword('');
                            setShowPassword(false);
                            setReplaceMode(false);
                          }}
                        >
                          Keep saved password
                        </Button>
                      </div>
                    )}
                  </div>
                )}

                {needsConsentManual && (
                  <div className={styles.stackTight}>
                    <Notice
                      tone="attention"
                      title="This connection isn’t encrypted."
                      message="Anyone on this network could read your password and conversations. Use HTTPS, or allow this unencrypted connection for this computer."
                    />
                    <Switch
                      checked={cleartextAllowed}
                      onChange={setCleartextAllowed}
                      label="Allow unencrypted connection"
                      data-testid="server-cleartext-toggle"
                    />
                  </div>
                )}

                {verdict && (
                  <div className={styles.stackTight} data-testid="server-probe-verdict">
                    <Notice
                      tone={verdict.tone}
                      title={verdict.title}
                      message={verdict.message}
                      details={verdict.details}
                      copyDetails={Boolean(verdict.details)}
                    />
                    {showSaveWithoutTesting && verdict.tone === 'attention' && (
                      <div className={styles.linkRow}>
                        <Button variant="tertiary" size="sm" onClick={handleSaveWithoutTesting}>
                          Save without testing
                        </Button>
                      </div>
                    )}
                  </div>
                )}

                <div className={styles.linkRow}>
                  <Button
                    variant="secondary"
                    loading={testing}
                    disabled={saving}
                    onClick={() => void handleTestManual()}
                  >
                    Test connection
                  </Button>
                </div>

                {isEdit && (
                  <div className={styles.linkRow}>
                    <Button
                      variant="ghost"
                      size="sm"
                      data-testid="server-remove"
                      onClick={() => setRemoveOpen(true)}
                    >
                      Remove server
                    </Button>
                  </div>
                )}
              </div>
            )}

            <div className={styles.rememberRow}>
              <input
                id={rememberPasswordId}
                type="checkbox"
                className={styles.rememberCheckbox}
                checked={settings.rememberPasswords}
                onChange={(event) => settings.setRememberPasswords(event.target.checked)}
                aria-describedby={rememberPasswordNoteId}
                data-testid="remember-password-checkbox"
              />
              <div className={styles.rememberText}>
                <label htmlFor={rememberPasswordId} className={styles.rememberLabel}>
                  Remember the password on this computer
                </label>
                <span id={rememberPasswordNoteId} className={styles.rememberNote}>
                  Keeps the password in this browser.
                </span>
              </div>
            </div>

            {saveError && (
              <Notice
                tone="attention"
                title={saveError.message}
                details={saveError.details}
                data-testid="server-save-error"
              />
            )}
          </div>
        </div>

        <div className={styles.pinnedFooter}>
          <Button
            variant="primary"
            size="lg"
            fullWidth
            loading={primaryLoading}
            disabled={primaryDisabled || testing}
            data-testid="server-save"
            onClick={primaryOnClick}
          >
            {primaryLabel}
          </Button>
        </div>
      </div>

      {isEdit && existing && (
        <Dialog
          open={removeOpen}
          onClose={() => setRemoveOpen(false)}
          title={`Remove ${existing.name}?`}
          description="This forgets the saved address and password on this computer."
          footer={
            <>
              <Button variant="ghost" onClick={() => setRemoveOpen(false)}>
                Cancel
              </Button>
              <Button variant="attentionFill" data-testid="server-remove-confirm" onClick={handleConfirmRemove}>
                Remove
              </Button>
            </>
          }
        />
      )}
    </Screen>
  );
}

export function AddServerScreen() {
  return <ServerEditor mode="add" />;
}

export function EditServerScreen() {
  return <ServerEditor mode="edit" />;
}
