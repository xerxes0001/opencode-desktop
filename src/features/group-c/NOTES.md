# Group C implementation notes

Scope: Requests hub, inline permission/form cards, permission review sheet,
always-allow confirmation, form renderer (sheet/full-screen), changes/review.
Only files under `src/features/group-c/**` were changed.

## Structure

- `index.tsx` — public exports (`RequestsScreen`, `ReviewScreen`, `PermissionCard`,
  `FormRequestCard`, `PermissionSheetHost`, `FormRendererHost`).
- `components/` — screens, hosts, cards, sheet, form renderer, diff viewer.
- `lib/` — permission title mapping, form `when`/validation/payload logic,
  review storage and the wide-layout hook.
- `styles/` — two CSS Modules; every value references `src/shared/tokens.css`.

## Assumptions and interpretations

- **Session context on request cards**: the Requests hub shows the session title
  and project basename (resolved from the sessions store, with one
  `GET /api/session/:id` fallback). Tapping it opens the session. Other card
  contexts do not show that line.
- **Hydration**: mount and SSE resync call `refreshApprovals()` (global
  location-scoped lists), then merge `GET /api/session/:id/permission` and
  `/form` for up to 25 loaded/active sessions and dedupe by id in the shared
  approvals store.
- **Auto-presentation**: `PermissionSheetHost`/`FormRendererHost` auto-open a
  newly asked request once when the matching `/session/:id` route is open, the
  document is visible and no other sheet is open (150 ms delay, never re-opened
  after dismissal). Global MCP forms (`sessionID: "global"`) are not auto-opened.
- **Resolved cards**: a locally answered permission flips to a quiet state and
  the Requests list removes it when the store drops it. A permission handled
  elsewhere (SSE or 404/409) flips quiet with the "Handled elsewhere." toast.
  No 150 ms fade-out is implemented; removal comes from the store update.
- **Forms**: `hidden` fields are not rendered and are excluded from validation
  and the reply payload. Active booleans are always included (off is treated as
  an answer); empty optional strings/multiselects are omitted. Custom options
  are kept in local state and become normal answer values.
- **Full-screen form**: built locally with the shared portal/focus-trap helper
  (`useModal`) because shared `Dialog` is a 420px modal, not a full-screen route.
- **Review persistence**: comments live under `STORAGE_KEYS.reviewComments`
  (`{ [sessionId]: ReviewComment[] }`), viewed files under `reviewViewed`,
  guided mode under `reviewGuided`, diff mode under `reviewDiffMode`. The spec's
  literal `viewed:<sessionId>:<file>` key is represented inside the shared
  `reviewViewed` map.
- **Ask about file** follows the convention with Group B: read
  `STORAGE_KEYS.drafts` as `Record<sessionId, string>`, append
  `\nAbout <file>: ` (or set it when empty), write back, then navigate to
  `/session/:id` with router state `{ focusComposer: true }`.
- **Sending review comments** posts one prompt through
  `api.sendPrompt(sessionId, { text, delivery: 'steer' })`; the text is
  `Review comments on the changes:` followed by `<file>:<line> — <text>` and a
  `> excerpt` line when available. Draft comments only; on success they become
  `sent`, on failure drafts stay with a Retry notice.
- **Review edit comment**: comments can be added, resolved/unresolved and
  deleted; free-text editing of an existing comment is not implemented.
- **Diff notes**: unparseable patches fall back to a raw mono patch with stats;
  empty patches say "No textual diff". Split view uses shared `toSplitRows`.
- **Offline/401**: the global banner is owned by `AppShell`; Group C dims stale
  content and disables server actions (answers, sends, cancels) without
  duplicating that banner copy. Review drafting and copy actions stay local.

## Known gaps / follow-ups

- No browser/dev-server verification was run in this worktree (unit tests,
  typecheck, token lint and build only).
- Toast on a form answered elsewhere is not emitted from `FormRequestCard`
  (the card flips to Answered/Dismissed quietly) to avoid a false
  "Already handled" toast when the user answered it themselves.
- Comment editing, per-request fade-out animation, and a saved-permissions
  management screen are out of scope.
