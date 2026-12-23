# Group A — implementation notes

Delivered: Welcome, Servers list, Add/Edit server (pairing + manual),
Home, All conversations, New conversation, and the server-switch sheet
(profile chip lives on Home). All screens read route params/search and
the shared stores internally; no props are required by `App.tsx`.

## Assumptions and choices

- `?next=` handling: `safeInternalPath` accepts only same-app absolute
  paths (single leading `/`, no backslash/scheme/whitespace), rejecting
  `/`, `/welcome`, and `/servers/new`. Welcome forwards a safe `next`
  to `/servers/new`; a successful Add save navigates there, else `/home`.
- Welcome settings gear renders only when a saved profile exists.
  “Just show me” shows the honest offline-preview Notice; no demo data.
- Pairing is the default Add mode. Clipboard read failure (or
  “Paste code manually”) reveals the multi-line field. The pasted code
  is cleared from the field immediately after parsing and is never
  rendered back; errors come only from the shared pairing parser copy.
  Manual address paste is intercepted the same way when it looks like a
  pairing payload.
- Pairing candidates use shared `probePairing` (loopback first,
  dedupe, cleartext hold-back). Held http origins get one consent
  switch; “Try again” re-probes with those origins confirmed.
- Manual save runs the probe first (“Save and connect”); edit saves
  re-probe only when address/username/password actually changed.
  “Save without testing” appears only after a failed probe with valid
  fields + cleartext consent. Storage failures surface as
  “Couldn’t save this server on this computer.”
- Password handling: obscured, `autocomplete="off"`, spellcheck off.
  Paste (button or paste event) strips whitespace and an optional
  leading `server password ` prefix. Eye toggle reveals (mono).
  Edit shows “Saved · Replace” and never renders the saved password;
  a blank replacement keeps the saved secret. `?focus=password`
  reveals and focuses the field.
- Home decision cards are wired exactly per contract —
  `<PermissionCard request variant="compact" context="home" testIdPrefix="needs-decision-card" />`
  and `<FormRequestCard form testIdPrefix="needs-decision-card" />`
  imported from `../group-c`. On this branch the Group C placeholders
  return null, so cards are absent until the Phase 3 merge; nothing is
  reimplemented locally.
- Home filter/search state: running-filter is kept in module memory so
  it survives Home → session → Home within the app session. Home
  clears any All-conversations search query left in the shared sessions
  store on mount. Running elapsed uses `session.time.updated` as the
  start proxy (the shared store exposes no execution-start timestamp).
- New conversation: default agent is passed only after a best-effort
  `api.listAgents()` check (kept when the list is empty/unavailable);
  the default model from settings is passed as-is (server validates).
  Title is omitted so the server titles the session. A failed first
  prompt keeps the draft, toasts, and navigates to the created session
  with `state.promptError` for Group B to surface with Retry.
- Draft persistence uses the shared storage adapter under the
  `draft:new` key inside `ocd.drafts.v1`, with attachment data URLs in
  `ocd.draftAttachments.v1`. Each draft plus attachments is limited to
  2 MB of serialized UTF-16 JSON bytes; over-limit or failed writes show
  a visible inline notice and keep the in-memory draft usable. A failed
  first prompt transfers that current in-memory draft and attachments
  into the created session so Retry restores both (with the same visible
  warning if storage cannot hold the transferred copy).
- Phase 4 additions: Home/All session rows expose `data-session-row` for
  roving Up/Down navigation and `/` focuses conversation search on these
  routes via the shared `AppShortcuts` host.
- Global connection banners remain AppShell-owned on non-`/servers*`
  routes; Group A renders its own inline 401/offline notices on
  `/servers` and `/servers/:id` only (no duplicate banner on Home).

## Shared gaps / open issues

- Group C `PermissionCard`/`FormRequestCard` are null placeholders on
  this branch; Home “Right now” decision cards appear after merge.
- Group D `ModelPickerHost` is a null placeholder on this branch; the
  New-conversation model chip calls `openModelPicker({mode:'default'})`
  as specified and will work after merge.
- No shared “execution started at” timestamp in the sessions store;
  Home running elapsed is approximate (see above).
- Pairing verdict “Needs HTTPS” from spec §5.3 has no distinct shared
  verdict; TLS/other failures surface as “Couldn’t reach” candidate
  rows (manual form maps them to the secure-connection message).
- The manual address placeholder follows spec §5.3 example copy only;
  it is never used as a functional default.
