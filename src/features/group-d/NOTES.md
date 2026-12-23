# Group D — implementation notes (Phase 2, task t-d)

Implemented from `docs/phase-1-spec.md` §3, §8, §9, §10, §11, §13 as a clean-room
reimplementation using only shared primitives/tokens. Files live under
`src/features/group-d/**` only.

## What was built

- **D1 Settings hub** (`SettingsHubScreen.tsx`): back → previous/`/home`; search field
  (`settings-search`) filters the five main rows live plus nested Appearance /
  Notifications / Voice typing / About destinations while searching; empty state
  `No settings match ‘<query>’.`; Enter opens the first match; server/agent/model
  subtitles come from the real connection + settings stores; footer version caption.
  A static Keyboard shortcuts section (`settings-shortcuts`) lists composer send,
  force-send, Escape, list arrows, `/` search focus and Ctrl/Cmd+K without adding
  a new Settings screen.
- **D2 Agent** (`AgentSettingsScreen.tsx`): loads `api.listAgents()` dynamically
  (hidden/internal filtered again locally), Server default row first, selection writes
  the local settings store immediately. Loading skeleton, error + Retry (Server default
  stays selectable), empty note, offline dimming, and a stored agent that no longer
  exists on the server is cleared with an explanatory note. No server mutation.
- **D3 Conversation defaults** (`ConversationSettingsScreen.tsx`): Default model row
  resolves the saved ref against `api.listModels()` (fallback to the ref id) and opens
  the shared picker via `openModelPicker({ mode: 'default' })`; Default agent row →
  `/settings/agent`; `showReasoning` / `sendWithEnter` switches persist locally
  (supporting copy changes when "Send with Enter" is off).
- **D4 This app** (`ThisAppScreen.tsx`): Appearance / Notifications / Voice typing /
  About rows with spec subtitles, version footer. Diagnostics live on About.
- **D5 Appearance** (`AppearanceScreen.tsx`): preview card; tabs Colours / Style /
  Background / Text & motion (spec §8.5 labels; ids `appearance-tab-colours|style|background|text-motion`);
  Auto/Light/Dark via shared `setMode`; Graphite selectable, Nord/Catppuccin/Dracula/
  Tokyo Night/Gruvbox/Rose Pine/Solarized disabled with "Not in this build";
  "See all themes" sheet lists all 31 spec names with only Graphite enabled;
  Solid style + Plain background selected, deferred styles/custom background disabled;
  text size via `setTextSize`, reduce motion via `setReduceMotion` (shared store
  applies `data-*` attributes to the root immediately).
- **D6 Notifications** (`NotificationsScreen.tsx`): persisted finished/questions/
  long-work/quiet-hours switches via `updateNotifications`; quiet `HH:MM` fields are
  format-validated (invalid input is not persisted) and equal times show
  "Choose a different end time." with quiet hours treated as off until corrected;
  overnight windows wrap past midnight. "Send test notification" shows a real
  portal-rendered `InAppAlert` ("Test notification" / "In-app alerts are working.",
  dismiss X) after 150 ms, or a quiet-hours toast when quiet time is currently active.
  The page now also shows real browser-notification permission state with an
  explicit "Enable browser notifications" button only while permission is
  `default` and not yet attempted; permission is never requested on mount.
  Granted/denied/unsupported states explain themselves honestly. These
  preferences drive both native Web Notifications (when granted and the tab
  is unfocused) and in-app alerts as fallback; `NotificationHost` handles
  attribution, quiet hours, click-to-open, and never requests permission.
- **D7 Voice** (`VoiceScreen.tsx`): honest unavailable notice (`voice-unavailable`),
  disabled speech-model cards, "Models aren’t installed", disabled language/pause
  segments and stop-when-stopped switch. No microphone prompt, no downloads.
- **About** (`AboutScreen.tsx`): app name/version, honest diagnostics (active server
  name/address origin, connection status, server version from `/api/info` via the
  connection store, platform "Browser"), local-storage privacy note, licences line.
- **D8/D9 Model picker** (`ModelPickerHost.tsx`): driven by the shared
  `useModelPicker` store; titles/testids per §11; `switch-model-sheet` in switch mode.
  On open it fetches the session (when a `sessionId` is given) for location + current
  model/agent/token estimate, then loads models/agents/default model in parallel
  (`api.listModels/listAgents/getDefaultModel`, location-scoped when known). An
  in-memory catalog cache paints instantly and drives the
  error-with-cache ("Showing the last list") state; errors with no cache show
  "Couldn't load models." + Retry (`model-picker-retry`). Visible models are
  `enabled !== false && status !== 'disabled'`, grouped by `providerID` (no provider
  display-name endpoint exists in the shared API — see gaps). Search matches
  name/id/modelID/provider. Thinking chips (Default + mapped variant labels) appear
  only when the drafted model has variants. "Free" chip only when a cost array exists
  and every input/output is 0. Server default row only in default mode (labelled with
  the resolved `/api/model/default` name or "Server default").
  - Session apply: `api.setSessionModel` (variant omitted when empty) then
    `api.setSessionAgent`, sequentially; model failure → "Couldn't change the model."
    + Details + Retry (draft kept); agent failure after model success → "Model
    changed, but the agent couldn’t be switched." and the sheet stays open with the
    updated current model; success best-effort reloads the session runtime and
    closes. Unchanged selection just closes with no server call.
  - Default apply: validates the draft against the loaded list (a stored default
    missing from the server renders disabled as "Unavailable on this server" and
    cannot be applied until reselected or replaced by Server default), then saves via
    `setDefaultModel`/`setDefaultAgent` (Server default → `defaultModel: null`). No
    server call.
  - Switch apply: current model row disabled with "Current model"; a model whose
    `limit.context` is below the session token estimate
    (`input + output + cache.read + cache.write`, best-effort) is disabled with
    "Conversation too long for this model"; button "Use model and try again" applies,
    closes, then invokes the stored `onApplied` callback (never invoked in
    session/default modes, never on failure).
  - Offline/unauthorized: session/switch Apply disabled with "Connect to the server
    to change models."; default mode can still save locally from the cached list.
  - Escape/scrim close + focus trap/restore come from the shared `Sheet`/`useModal`.

## Shared-foundation gaps (built locally in this folder instead of editing shared files)

- Shared `Segmented` cannot carry per-option `data-testid`s (only a container id), so
  Appearance uses a local segmented control (same roles/keyboard pattern, token
  styling) to provide `appearance-mode-<mode>` and `appearance-text-size*` testids.
- Shared `ListRow` has no `aria-pressed` prop and renders support text only; agent
  selection state is conveyed with a trailing check icon. Picker option rows are
  local buttons for radio semantics + disabled captions.
- No shared provider-list API exists, so picker groups are labelled with
  `providerID` (spec allows this fallback).
- `Sheet` footer is used for the pinned apply bar; thinking/search sit at the top of
  the scrollable body rather than a truly sticky header (shared Sheet has no sticky
  header slot).
- App version is a local constant (`APP_VERSION = '0.1.0'`, matching `package.json`)
  because `resolveJsonModule` is not enabled in the shared tsconfig.

## Assumptions / open issues

- About back navigation uses history-back with `/settings` fallback (route table says
  "previous"); all other subpages back to their spec parents (hub → previous/`/home`
  via the same helper).
- Hub search includes nested Appearance/Notifications/Voice/About entries only while
  querying (the five spec rows at rest); Enter navigates to the first match.
- Conversation-defaults model label resolves against a best-effort `listModels()`
  fetch; before/without it, the stored ref id is shown (name arrives when available).
- In switch mode the Agent section is shown (same picker body as session mode per
  §8.9) and a changed agent is applied after the model, before `onApplied` fires.
- Picker catalog is refetched on every open; the in-memory cache only provides
  instant paint and the error-with-cache fallback (no freshness window).
- Notifications: finished/questions/run-failure native and in-app alerts (plus
  long-work check-ins while open) are driven app-wide by `NotificationHost`; this
  screen persists the preferences, shows permission status and the explicit
  permission button, and triggers the deterministic in-app test alert. No
  auto-dismiss timer on the test alert (dismiss X only).
- Voice "Read aloud" intentionally omitted per spec §8.7.
- Theme/style/background swatches for deferred packs use neutral tokens only (no
  invented brand palettes), per spec.
