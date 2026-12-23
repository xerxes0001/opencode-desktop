# Group B implementation notes

Scope: Conversation view, transcript projection, streaming assistant text and
reasoning, tool/shell cards, transcript notices/markers, composer and
attachments, pending/offline sends, Stop/steer/queue, jump-to-latest, rename and
delete. Only files under `src/features/group-b/**` are changed.

The Group B worker hit the free-model usage limit before committing; the
coordinator verified the existing implementation, added the state tests and
this note, and committed the branch.

## Structure

- `index.tsx` — exports `ConversationScreen`.
- `components/ConversationScreen.tsx` — route screen, runtime hydration,
  drafts, offline queue, approvals, rename/delete overlays, scroll anchoring.
- `components/ConversationComposer.tsx` — composer, model/approvals/mic chips,
  send options (steer/queue), attachments, focus handling.
- `components/Transcript.tsx`, `MessageView.tsx`, `ToolCards.tsx`,
  `TranscriptNotices.tsx`, `Markdown.tsx`, `PendingSends.tsx`,
  `ConversationOverlays.tsx` — transcript and overlay rendering.
- `state/projection.ts` — pure transcript/event projection, message
  normalization and helpers.
- `state/useLiveProjection.ts` — per-session SSE subscription.
- `state/drafts.ts` — per-session drafts map (`STORAGE_KEYS.drafts`,
  `{ [sessionId]: string }`), attachment data map
  (`STORAGE_KEYS.draftAttachments`), and local offline prompt queue.

## Assumptions and interpretations

- **Drafts + prefill:** draft text is stored under the shared `drafts` map,
  preserving unrelated keys (including A's `draft:new` and C's review
  prefill), and per-session attachment data lives in
  `STORAGE_KEYS.draftAttachments`. Drafts and attachments survive reloads,
  route changes and failed sends/Retry; the shared 2 MB per-draft budget
  and failed-write results surface an inline attention notice while the
  in-memory draft stays usable. C's "Ask about file" navigates with router
  state `{ focusComposer: true }`; `ConversationScreen` increments a focus
  request and the composer focuses its textarea.
- **Composer shortcuts:** shared `Composer` sends on Enter (when Send with
  Enter is on), adds a newline on Shift+Enter, and force-sends on
  Ctrl/Cmd+Enter even when Enter-to-send is off. Global `/`, Escape, list
  arrows and Ctrl/Cmd+K live in `src/app/AppShortcuts.tsx`.
- **Approvals:** `PermissionCard` / `FormRequestCard` use the agreed Group C
  contract (`chat-permission-card-<id>` and `form-request-card-<id>`).
  `ConversationScreen` listens for `permission.asked` / `form.created` for the
  open session and auto-opens the matching C sheet once if no sheet is open and
  the document is visible. (Group C hosts also have auto-present logic; both
  check the shared approvals sheet before opening.)
- **Switch model:** opens D's picker in `switch` mode; `onApplied` retries the
  last prompt only after a successful apply.
- **Pending sends:** server inbox entries come from the shared runtime;
  offline queued prompts live in `ocd.chatOfflineQueue.v1` and flush on
  reconnection after `loaded` and idle. A failed flush blocks further flushes
  until the user edits/retries/resets.
- **Attachments:** selected files are read as data URLs (max 5 files, 20 MB
  each); images get a local thumbnail preview and lightbox. No microphone
  capture is ever requested; the mic opens an honest unavailable sheet linking
  to Voice settings.
- **Events:** live projection subscribes directly to the global SSE bus so
  long streams are not truncated by the runtime's bounded event buffer.
  Hydrated messages are authoritative once complete; ephemeral live rows are
  merged with stable ids.
- **Delete/rename:** delete calls the runtime delete endpoint; a confirmed
  delete navigates to `/home` with a toast. Rename updates the session title
  through the runtime store.
- **Viewed marker/diff badge:** opening a loaded session calls
  `markSessionViewed` best-effort; the Changes button fetch count is
  best-effort and the Review screen owns its own error state.

## Known gaps / follow-ups

- No group-specific component tests were written before the worker stopped;
  coordinator added pure state/projection tests (`state/state.test.ts`) and
  browser smoke coverage exercises the live conversation route.
- Approval auto-open is present in both Group B and Group C hosts; both guard
  on the shared sheet state, so only one sheet opens, but the duplication
  could be consolidated in a later cleanup.
- Slash commands, skills, @-mentions, voice capture and native wide-pane chat
  parity remain out of scope as specified.
