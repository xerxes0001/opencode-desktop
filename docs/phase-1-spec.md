# OpenCode Desktop — Phase 1 Specification

Status: **LOCKED for Phase 2**, updated for the implemented desktop theme-pack and browser-terminal extensions

Date: 2026-12-23 (updated 2026-12-24)
Product name in UI: **OpenCode** (window/app label: OpenCode Desktop)  
Implementation stack: **React + TypeScript + Vite web app (browser is the build/verification target)**; Tauri 2 wrapper config (`src-tauri/tauri.conf.json`) and a short README section are included for wrapping on a real laptop later  
Target server: **OpenCode 2 HTTP API**, protocol verified live against **2.1.1**; the server address is **always user-configurable** (a profile field, never hardcoded — `http://127.0.0.1:4097` is only a placeholder/example for local development)

---

## 0. Authority, clean-room rule, and honesty rules

1. This document is the single contract for Phase 2. Screen agents implement only what is written here or directly shown in the referenced layout screenshots.
2. **Clean-room:** this project is written from scratch. No source file, asset, vector icon, font file, or repository code is copied, vendored, or cloned from the reference app. Observable behaviour, layout, copy, spacing, colours, and interaction patterns from the native app are treated as product requirements and re-implemented in React/TypeScript/CSS.
3. The reference installed app is the Android OpenCode Mobile native app (`opencode-mobile-next`, v3.0.x). It is a **behavioural and visual reference only**. Mobile-only capabilities (Termux installer, QR camera scanning, Android speech engines, Android keystore, Android notifications) are not assumed to exist on a laptop.
4. **Live server facts win over older beta protocol notes.** Where the live 2.1.1 API differs from earlier beta notes, this spec uses the live shape and calls the difference out.
5. Do not fake server-backed behaviour. Every core flow talks to a real OpenCode server. If a server cannot be reached, show the specified error/offline state. A local-only fixture must be visibly labelled and must never pretend a request succeeded.
6. **Browser target only in this environment.** Do not attempt Tauri compilation or install a Rust toolchain. Build and verify as a plain web app on the Vite dev server. Leave `src-tauri/tauri.conf.json` and a short README section describing how to wrap the frontend with Tauri 2 on a real laptop later, but spend no time on the Rust toolchain. Packaging is deferred, not silently swapped for another framework.
7. Nothing in this project is pushed to any remote.

---

## 1. Scope

### 1.1 Included (production-quality, server-backed)

| Group | Screens / surfaces |
|---|---|
| **A** | Welcome/first run; Servers list; Add/Edit server with paste-first pairing and manual entry; Home / Conversations; All conversations + search; New conversation (project + initial draft); global connection / password-changed banner |
| **B** | Conversation view: header, transcript timeline, streaming assistant text/reasoning, tool-call cards, shell cards, transcript notices and markers, retry/failed states, composer, attachments, pending sends/inbox strip, Stop/steer/queue, jump-to-latest, conversation rename/delete, model chip launching picker |
| **C** | Requests hub (pending permissions + forms); inline permission card; permission review sheet with Allow once / Always allow / Reject with optional message; Always-allow confirmation; FormRenderer sheet/full-screen; Changes/Review screen (file list, diff viewer unified/split, viewed state, comments, copy patch, send comments / ask about file) |
| **D** | Settings hub + search; Settings → Agent; Settings → Conversations; Settings → This app; Appearance (mode, all 31 selectable dark/light theme packs, style/background/text & motion tabs); Notifications; Voice typing settings; Help/About; Model picker sheet (session mode and new-session/default mode); Switch-model sheet |
| **Terminal** (desktop extension) | `/terminal`: browser terminal using real OpenCode 2 server PTY sessions — tabs, create/close/refresh, live input/output via ticket-authenticated WebSocket, resize, reconnect with cursor resume, read-only exited state, and theme/mode/text-size/reduced-motion follow |

### 1.2 Explicitly deferred / open (not faked)

These exist in the native Android app but are **out of scope for this build** and must not be represented as working:

- Phone-side setup (`On this phone` / Termux / Linux runtime / Tailscale), QR-camera scanning, phone-local server management.
- Dedicated screens for files, git client, projects/workspaces, AI Team/agents hub, schedules, plans/usage dashboards, MCP, integrations/credentials, automations, library, custom providers. (A dedicated terminal screen is instead implemented as a desktop extension; see §8.10.)
- Visual style schools beyond Solid, custom backgrounds, Arabic/RTL and other locales. All 31 colour theme packs are implemented (see §8.5).
- Speech capture/transcription engines, read-aloud voices, model downloads.
- OS-level desktop notifications and background checks (in-app notification preferences are included; OS delivery is not wired).
- Session fork/export/import/share, revert, move, slash commands, skills picker, @-mention autocomplete, archived-session browser.
- Native offline “Just show me” demo experience. The welcome action is shown for layout parity; tapping it shows an honest notice that the offline preview is not part of this build (see §3.1).

Anything in this list that a screen needs to mention is shown as disabled/absent with an honest explainer, never as a working mock.

### 1.3 Desktop layout decision

The reference is a phone app, but the native code has separate wide/compact layouts that were only partially observable. For this laptop application:

- Default window: **1180 × 820**, minimum **960 × 640**. Window background is `ground`.
- **Single centered application column** so the phone layouts keep their proportions and visual rhythm: reading screens (chat, settings, servers, requests, new conversation) use `max-width: 760px`; home/all conversations use `max-width: 820px`; diff review uses up to `1180px` with a file sidebar when the window is ≥ 1000px wide, collapsing to a file-picker sheet below that.
- Top bars span the column, not the whole OS window; no invented left navigation rail or desktop menu bar.
- Bottom sheets stay **bottom-anchored within the centered column**, max-width `560px`, with scrim covering the full window. Dialogs max-width `420px`, radius 24.
- This centered desktop framing is a deliberate desktop adaptation; native exact wide-screen pane behaviour is an open question (§15).

---

## 2. Design tokens (single source of truth)

All visual values come from these tokens. **No screen may invent a colour, spacing value, radius, font size, or shadow.** Screens reference CSS variables / shared components only.

### 2.1 Colour roles — Graphite (default)

No red/error role exists. Destructive and warning actions use attention/amber; successful additions use success; removed diff lines use text2 with a subtle neutral wash.

| Role | Dark | Light |
|---|---|---|
| ground | `#1F1E1C` | `#F3F1EC` |
| surface1 | `#252420` | `#F8F7F4` |
| surface2 | `#2C2B28` | `#FFFFFF` |
| surface3 | `#3B3A38` | `#DAD6CD` |
| hairline | `#F3F1EC` @ 10% | `#1F1E1C` @ 10% |
| text1 | `#F3F1EC` | `#1F1E1C` |
| text2 | `#B9BEC6` | `#4F5359` |
| text3 | `#B9BEC6` | `#54524E` |
| accent | `#7E9AFF` | `#3A4FD1` |
| onAccent | `#1F1E1C` | `#FFFFFF` |
| partner | `#6BA8D9` | `#3071A1` |
| onPartner | `#1F1E1C` | `#FFFFFF` |
| attention | `#E0A23A` | `#6F4A03` |
| attentionFill | `#E0A23A` | `#E0A23A` |
| onAttentionFill | `#1F1E1C` | `#1F1E1C` |
| attentionSurface | `#E0A23A` @ 9% | `#E0A23A` @ 14% |
| attentionLine | `#E0A23A` @ 30% | `#906102` @ 30% |
| success | `#90AA8D` | `#5B7457` |
| scrim | `#000000` @ 58% | `#000000` @ 58% |
| codeKeyword | `#7E9AFF` | `#3A4FD1` |
| codeString | `#EC7E65` | `#B1432C` |
| codeType | `#6BA8D9` | `#3071A1` |
| elevationShadow | `#000000` @ 30% | `#000000` @ 30% |

Additional fixed values: QR ink `#1F1E1C`, QR paper `#FFFFFF` (not needed in scope); mark tint = accent/partner tint at 16%.

Semantic use:
- **ground**: page background. **surface1**: inset/hero surfaces and details surfaces in dark. **surface2**: cards, sheets, panels, dialogs. **surface3**: pressed/selected neutral wells, track fills, code containers on light.
- **accent**: primary buttons, selected controls, links, active focus, running/live indicators. **onAccent** on accent fills.
- **attention/amber**: approval-needed edges, warning notices, reject/deny/delete semantics, quiet-hours banner, attention chips. **attentionSurface/attentionLine** for amber cards/outlines.
- **success**: completed checks, added diff lines, positive test verdict.
- **partner**: secondary semantic (user bubble tint/partner icon accents, code types).
- Interaction alphas: pressed `0.08` overlay, hover `0.10` overlay, focus ring 2px accent; disabled opacity `0.38`; stale/offline data opacity `0.60`.

Theme mode: `Auto` follows `prefers-color-scheme`; `Light` / `Dark` override. **31 theme packs** are selectable in Appearance and persisted through `data-theme` on the document root; **Graphite** remains the default. Graphite keeps the explicit reference roles in this section. Every other pack defines its own dark and light base palette in `tokens.css`, and the shared semantic roles (surfaces, text tiers, hairlines, fills, terminal ANSI tokens) are derived from those base values with `color-mix`. Preview swatches use the same `data-theme-preview` / `data-mode-preview` tokens without changing the active theme.

### 2.2 Typography

Fonts (bundled local webfonts):
- Sans: **Geist** (weights 400, 500, 600; additional 650–800 may be available but UI uses 400/500/600).
- Mono: **Geist Mono** weight 400.
- Fallback: `system-ui, -apple-system, "Segoe UI", sans-serif` / `ui-monospace, "SFMono-Regular", Menlo, monospace`. Arabic fallback is out of scope.

| Role | Size / line-height | Weight | Tracking |
|---|---|---|---|
| LargeTitle | 28 / 34 | 500 | -0.28px |
| Title | 22 / 28 | 500 | 0 |
| Headline | 16 / 22 | 500 | -0.17px |
| Body | 16 / 24 | 400 | 0 |
| RowTitle | 16 / 22 | 500 | 0 |
| Secondary | 13 / 18 | 400 | 0 |
| Label | 13 / 18 | 500 | 0 |
| Caption | 13 / 18 | 500 | 0 |
| Button | 16 / 20 | 500 | 0 |
| Mono | 13 / 19 (Geist Mono) | 400 | 0 |

Text colour defaults: titles/text1; supporting/text2; tertiary values/text3; muted metadata/text3. Markdown: body 16/24; headings map to Title/Headline/RowTitle; inline code Mono in surface3/inset with 4px horizontal padding and 4px radius; code blocks Mono 13/19 with 12px padding and radius 14.

Text size setting (`Default` = 1.0, `Large` = 1.15) scales font sizes only via root CSS variable; layout must not clip at Large.

### 2.3 Spacing, radii, sizes

Spacing scale (px): **4, 8, 12, 16, 20, 24**. Semantic: gutter 16; section gap 24; label gap 8; panel padding 16; row title/supporting gap 2; chip gap 8.

Radii (px): button/field 14; code/details 14; popover 14; panel corner 18; card 22; bubble 20 (tail corner 6); panel/dialog 24; composer 26 (wide 18); sheet top corners 30; nav bar 22; icon tile 9; mark 12; request tile 9; priority plate 4; pill fully rounded.

Fixed dimensions:
- Button height 52; compact button 40; composer action 40; chips/pills height 32; min interactive target **48** (hit area; visual may be smaller); icon tile 28×28; agent mark 44×44 (icon 22); small icon 20; standard icon 24; row heights 56 one-line / 64 two-line; choice rows ≥ 56; panel inset 24; side sheet rail 20; nav height 60; progress bar 4 high radius 2; loading bar 2; live dot 8; needs-you indicator dot 8 / edge 4; skeleton row 64; handle 36×5 in 22-high band; QR max 240; scanner window 240; request tile 36; status line min 52; popover/pill height 32; details label column 160; crumb max 160; swatch preview 56; swatch dot 12; swatch min width 112.
- Borders: hairline = 1px solid hairline; attention edge = 3px attention (or 4px left edge on cards); focus ring 2px accent with 2px offset.
- Elevation: panels/sheets flat (0 elevation); floating menus/popovers: shadow `0 4px 12px -4px elevationShadow` + slight 10% shadow; dialog: `0 6px 16px -6px elevationShadow`; no other shadows.

### 2.4 Motion

| Token | Value |
|---|---|
| quick | 150ms |
| standard | 250ms |
| entrance | 900ms |
| step fade | 200ms |
| step flash | 300ms |
| step spring | 260ms |
| step breathe | 1600ms |
| copied hold | 2000ms |
| undo window | 8000ms |
| escalate after | 8000ms |
| typing settle | 300ms |

Curves: step ease `cubic-bezier(0.455,0.03,0.515,0.955)`; step out `cubic-bezier(0.25,0.46,0.45,0.94)`; enter `cubic-bezier(0.215,0.61,0.355,1)`; exit `cubic-bezier(0.55,0.055,0.675,0.19)`; emphasized three-point cubic approximated by `cubic-bezier(0.05,0.7,0.1,1)` for sheet/nav emphasis.

Rules: respect `prefers-reduced-motion: reduce` **and** the in-app Reduce motion setting; when active, all durations collapse to 0ms (no entrances, breathing glow, shimmer, caret blink, smooth scroll). Running indicators may still update statically (spinner shown as static progress ring or low-cost rotation disabled; show "Working…" text). Sheet entrance: 250ms translateY + scrim fade 150ms. Toast: 150ms fade/slide, auto-dismiss 4s (copied hold 2s). No flashy animations, no confetti.

### 2.5 Iconography

- Library: **lucide-react** outline icons (clean-room open-source set), stroke 1.75, round caps/joins. Map native Material-style glyphs to closest lucide outline icon. Do not copy native vector assets.
- Sizes: 16 inline/meta, 20 row leading / compact buttons, 22 agent mark, 24 top bar / primary icons; keep 48px hit area via button wrapper.
- Mapping (canonical token names in `Icon` component):
  - Navigation/chrome: `back` (arrow-left), `close` (x), `chevronRight`, `chevronDown`, `chevronUp`, `more` (ellipsis), `search`, `settings` (settings-2/sliders), `plus`, `check`, `externalLink`.
  - Connection: `laptop` (computer), `server`, `wifi`, `wifiOff`, `shield`, `shieldCheck`, `key`, `eye`, `eyeOff`, `clipboardPaste`, `refresh`, `copy`, `trash`.
  - Conversation: `message` (message-square), `send` (arrow-up or send), `stop` (square), `paperclip`, `mic`, `sparkles`, `bot`/`agent` (sparkle/bot), `user`, `clock`, `play`, `pause`, `bolt`, `hourglass`, `listChecks`, `compress` (minimize-2), `fileText`, `folder`, `warning` (triangle-alert), `info`, `checkCircle`, `xCircle`, `loader`.
  - Tools: `terminal` (square-terminal), `file`, `filePlus`, `filePen`, `fileDiff`, `folderOpen`, `globe`, `searchCode`, `wrench`, `code`, `text`.
  - Settings: `palette`, `bell`, `volume2`, `type`, `motion` (sparkles/activity), `info`, `help`, `book`, `moon`, `sun`, `monitor`, `shieldAlert`, `sliders`, `messageSquare`, `laptop`.
  - Review: `diff` (file-diff), `split` (columns-2), `unified` (rows-3), `comment`, `send`, `checkCheck`, `arrowUp`, `arrowDown`.
- Agent mark: 44px rounded square (radius 12) with 16% tinted accent or partner background and 22px icon; small request tile 36px radius 9; status marks 12px dots.

---

## 3. Shared screen-state patterns

Every data screen defines **loading, empty, error, offline/stale, and busy** states. Standard components:

- **Skeleton**: row blocks 64px high, radius 12, surface2; subtle pulse 1600ms unless reduced motion; lists show 3–5 skeleton rows; never show a fake spinner forever.
- **Loading state**: centered spinner/progress + label (e.g. “Loading conversations…”); delayed visibility 150ms to avoid flicker.
- **Empty state**: centered icon (optional, 44px mark), Title copy, Secondary supporting line, primary action where relevant. Vertical padding 32.
- **Error notice (`Notice`)**: inline card radius 14, padding 12–16, tone `attention` (amber surface + amber line + attention icon), detail body, optional action button/link, optional expandable `Details` (mono, selectable) and `Copy details` (copies diagnostic text, toast “Copied”). Tone `info` uses surface1/surface2 + text2; `progress` uses accent; `success` uses success.
- **Offline/stale**: persistent top banner below top bar: surface2, hairline bottom, icon wifiOff, Secondary text; stale content at 0.6 opacity if non-interactive; disable actions that require server and explain on press/disabled label.
- **Auth expired (401)**: persistent global banner across main screens: attentionSurface + attentionLine, text “Server password changed — reconnect”, action `Update password` → edit server screen with password field focused. SSE stops reconnecting on 401; no silent retry loop.
- **Server unreachable**: connection store status `offline`; show reconnect banner “Can’t reach the server — retrying…” with `Retry now`; SSE backoff 1s → 2s → 4s → 8s → max 15s. Keep already loaded data visible dimmed (stale) with actions disabled until reconnect.
- **Toasts**: bottom-center above composer/nav, surface2, text1, radius 14, shadow, max-width 420; action optional; `aria-live="polite"`.
- **Busy buttons**: spinner replaces icon/label or trailing spinner; disabled during await; prevent double-submit.

---

## 4. Navigation graph and routing

Use React Router with **HashRouter** (safe under Tauri asset protocol and Vite preview). Overlays are app-level state, not routes.

### 4.1 Route table

| Route | Screen | Group | Entry points | Exits |
|---|---|---|---|---|
| `/` | Bootstrap redirect | shared | app launch | no profile → `/welcome`; profile → `/home` |
| `/welcome` | Welcome / first run | A | bootstrap no profile; remove last server | `Connect to my computer` → `/servers/new`; `Just show me` → notice; settings icon → `/settings` only if profile exists (otherwise hidden) |
| `/servers` | Servers list | A | Settings → Server; connection banner; welcome secondary link | row → `/home` (switch) or edit `/servers/:id`; `Add server` → `/servers/new`; back → previous |
| `/servers/new` | Add server (pairing + manual) | A | welcome CTA; Servers → Add; 401 banner? | successful save → `/home`; back → previous; `Enter address by hand` toggles manual form in place |
| `/servers/:id` | Edit server | A | Servers row menu Edit; 401 `Update password` | save → back; remove → confirm → `/servers` or `/welcome` if none |
| `/home` | Home / Conversations | A | bootstrap/profile save; nav back from chats/settings | row → `/session/:id`; FAB `+` → `/new`; footer → `/conversations`; search icon → `/conversations?focus=search`; terminal icon → `/terminal`; settings icon → `/settings`; need-decision card → open permission sheet (C overlay) or `/requests`; server name → server switch sheet |
| `/terminal` | Terminal (desktop extension) | Terminal | Home header terminal icon; direct route | back → previous or `/home`; tabs select a loaded PTY; New terminal creates via `/api/pty`; Close confirms and deletes |
| `/conversations` | All conversations + search | A | Home footer or search icon | row → `/session/:id`; back → `/home` |
| `/new` | New conversation | A | Home FAB; empty state CTA; empty chat CTA | first send → creates session → `/session/:id`; back → previous; model chip → ModelPicker overlay |
| `/session/:id` | Conversation | B | Home/recent/search/new; Requests tile | back → `/home` (or history); header changes → `/session/:id/changes`; requests/permissions from card → C overlays / `/requests`; switch-model → D overlay |
| `/session/:id/changes` | Changes / Review | C | Conversation header/overflow; toast link | back → `/session/:id`; `Send comments` → sends prompt then `/session/:id`; `Ask about file` → returns to chat with prefilled draft |
| `/requests` | Requests hub | C | Home “Needs your decision” section header/link; conversation notice; direct route | permission/form tile → overlay; back → `/home`; session name → `/session/:id` |
| `/settings` | Settings hub | D | Home gear; welcome (only if profile) | rows → below; back → previous |
| `/settings/agent` | Default agent | D | Settings → Agent | back → `/settings` |
| `/settings/conversations` | Conversation defaults | D | Settings → Conversations | model row → ModelPicker (default mode); back → `/settings` |
| `/settings/app` | This app | D | Settings → This app | Appearance/Notifications/Voice/About; back → `/settings` |
| `/settings/appearance` | Appearance | D | This app → Appearance | back → `/settings/app` |
| `/settings/notifications` | Notifications | D | This app → Notifications | back → `/settings/app` |
| `/settings/voice` | Voice typing | D | This app → Voice typing; composer mic notice link | back → `/settings/app` |
| `/settings/about` | Help & About | D | Settings → Help; This app → About | back → previous |
| `*` | Not found | shared | unknown hash | button → `/home` or `/welcome` |

Redirect policy: opening any protected route without a saved server profile redirects to `/welcome` (preserving intended hash in query for post-connect navigation where safe). Settings hub search filters the hub rows and navigates on Enter/click.

### 4.2 Navigation graph (text)

```
Bootstrap/
   ├─ no profile ─> Welcome ──Connect──> Add server (new) ──save──> Home
   │                  └─Just show me─> honest notice (no navigation)
   └─ profile ────> Home <───────────────┐
                      │  │  │  │           │
          ┌───────────┘  │  │  └─ settings gear ─> Settings hub
          │              │  │                        ├─ Server ─> Servers list ─> Edit server
          │              │  │                        ├─ Agent ─> Default agent
          │              │  │                        ├─ Conversations ─> Conversation defaults ─(overlay ModelPicker)
          │              │  │                        ├─ This app ─> App ─┬─ Appearance
          │              │  │                        │                    ├─ Notifications
          │              │  │                        │                    ├─ Voice typing
          │              │  │                        │                    └─ About
          │              │  │                        └─ Help ─> About
          │              │  └─ search/footer ─> All conversations ─> Conversation
          │              ├─ FAB + ─> New conversation ─(first send)─> Conversation
          │              ├─ session row ──────────────────────────────> Conversation
          │              └─ needs-decision card ─> permission sheet / Requests hub
          │
          └─ Conversation ──header Changes──> Changes/Review ──back──> Conversation
                 │  │
                 │  ├─ pending permission/form card ─> sheet overlay / Requests hub
                 │  └─ composer model chip ─> ModelPicker (session overlay)
                 └─ mic button ─> unavailable notice ─> Voice settings (optional link)
```

### 4.3 Global overlays (no route)

- **Model picker** (D): opened from conversation composer chip, new conversation chip, Settings → Conversations default model. Mode: `session` (applies via Apply button) or `default` (stores client default and uses Apply bar).
- **Switch model** (D): opened from failed assistant reply notice; same picker body in session mode plus retry hook.
- **Permission review sheet** (C): opened from Requests tile, inline permission card `Details`, home need-decision card, auto-present when foregrounded on a session with a new ask and no other sheet.
- **Always-allow confirmation dialog** (C).
- **Form renderer** (C): sheet when ≤4 declared fields; full-screen dialog when ≥5 declared fields or any description >140 characters.
- **Server switch sheet** (A/shared): profile list with active check; opened from Home server chip; selecting switches active profile and refreshes.
- **Conversation overflow sheet / popover** (B): Rename, Open changes, Delete conversation (confirm), Close.
- **Toast host** (shared): app-level.
- **New-session project sheet** (A): inside `/new`; bottom sheet with project list.

Only one modal/sheet stack is open at a time except a confirm dialog over its parent sheet.

---

## 5. Group A — pairing, servers, session list

### 5.1 A1 Welcome / first run (`/welcome`)

**Purpose:** first launch when no saved server profile exists.

**Layout (centered column, max 760):**
- Top bar: brand/title **“OpenCode Connection”** left (32? use Title), optional settings gear on the right only when a profile already exists (normally hidden on first run).
- Large top air (48px), then hero question **“Where do you want to work?”** in LargeTitle (28/34).
- Choice card group (vertical, 12px gap):
  - **“On my computer”** card (only card shown on desktop; the native phone card “On this phone” is mobile-only and hidden). Icon `laptop`, title RowTitle, supporting copy Secondary: **“Connect to OpenCode running on your computer.”** Card is selected by default (accent border 2px + check/radio mark); surface2, radius 22, padding 16, min-height 72.
- Quiet text row below cards: button **“Just show me”** (tertiary/ghost, Label). Tapping shows a Notice/toast: **“Offline preview isn’t included in this desktop build. Connect a server to continue.”** No navigation, no mock data.
- Pinned bottom action within column: full-width primary hero button **“Connect to my computer”** (height 52, radius 14) → `/servers/new`.
- Scrollable if height < 600; bottom action remains visible.

**States:** default; busy (only during future phone setup, not used); no loading/error on this screen; if a profile exists route `/` directly to `/home` and hide welcome except when user removes last server.

**Accessibility:** heading is `<h1>`; choice card is a radio-like button (`role="radio"`, `aria-checked`); primary CTA has visible focus ring.

### 5.2 A2 Servers list (`/servers`)

**Purpose:** manage saved server profiles and choose the active one.

**Layout:**
- Top bar: back arrow (unless entered as first-run root: hide back), title **“Servers”**.
- Optional connection issue notice at top (401 → “Server password changed — reconnect” with `Update password`; offline → “Can’t reach <name>.” + `Retry`).
- List grouped on surface1/surface2:
  - Each saved row min-height 64: leading server mark (44×44 icon tile), title = profile name (RowTitle), supporting line = sanitized URL origin + `· Connected` / `· Offline` / `· Not checked` (Secondary, text2); active profile has accent check + “Active” chip; overflow `…` menu (Edit, Remove).
  - Tapping row: if active or selectable → select profile, connect, navigate `/home`; overflow Edit → `/servers/:id`; Remove → confirm dialog **“Remove <name>?”** body **“This forgets the saved address and password on this computer.”** actions Cancel / Remove (attention). Removing active profile selects next profile if any; if none → `/welcome`.
- Primary pinned bottom button **“Add server”** → `/servers/new`.
- Empty state (when navigated directly with no profiles): icon server, title **“No servers yet”**, body **“Add the address and password printed by OpenCode on your computer.”**, button **“Add server”**.

**States:** loading skeleton while profiles/status resolve; empty; list; busy during remove/connect; error notice with Retry/Details; offline statuses. Profiles load from local storage synchronously; connection statuses from probes/stream.

### 5.3 A3 Add / Edit server (`/servers/new`, `/servers/:id`)

**Purpose:** pair via pasted payload (primary), enter address manually, test, save; edit existing profile/replace password.

**Layout (max 760, scrollable form; pinned bottom primary action):**
- Top bar: back arrow; title **“Add server”** or **“Edit server”**.
- **Add mode — pairing-first block (default, manual form collapsed):**
  - Short label/copy: **“Pair with OpenCode”** (RowTitle), supporting Secondary **“On your computer, run `opencode2 pair` and paste what it prints.”** (mono inline for command).
  - Primary/tonal button row: **“Paste pairing code”** (icon clipboardPaste) — reads clipboard via `navigator.clipboard.readText()`; if clipboard permission/API unavailable, opens an inline multi-line paste field with helper **“Paste the pairing code here.”** Also an inline pairing text field can always be revealed with `Paste code manually`? Keep one clear field: show button; when clipboard read fails, show field and focus. Parsing is one path for clipboard/manual paste/manual URL interception.
  - Optional secondary text button **“Enter address by hand”** → switches to manual form (keeps pairing block hidden; link becomes **“Pair with a code instead”**).
  - **No QR/camera button** (desktop lacks camera pairing and native hides it on desktop).
  - Pairing parse errors use inline Notice attention with specific copy:
    - Empty/not JSON/no `urls`: **“That doesn’t look like an OpenCode pairing code.”**
    - URLs not array / too many / bad URL types: **“This pairing code has an invalid address list.”**
    - no usable URLs: **“This pairing code has no server address. Run the pair command again.”**
    - missing/wrong password: **“This pairing code is missing its password. Run the pair command again.”**
    - too long / invalid JSON: same generic invalid copy. Never echo the code/password in errors.
  - **Pairing probe progress:** after valid payload, show inline linked state card with spinner **“Checking addresses…”**, then either:
    - success: check icon + **“Connected to <origin>”** (never show password), optional address list of other candidates skipped, plus display name field (prefilled suggestion from hostname, e.g. `laptop` or host) and primary **“Save and connect”**.
    - all failed: attention notice **“Couldn’t reach any address in this code.”** plus per-address rows (sanitized origin only) with verdict text: `Answered`, `Couldn’t reach`, `Wrong password`, `Server starting`, `Not an OpenCode 2 server`, `Needs HTTPS`, `Skipped — unencrypted address needs permission`; button **“Try again”**; **“Paste another code”** resets.
  - Address candidate order on desktop: loopback (`localhost`, `127.0.0.1`, `::1`) first, then routable addresses. HTTPS routable allowed; `http://` non-loopback requires explicit cleartext consent before probing (see manual form). Deduplicate URLs, trim, strip trailing `/api` or `/`; only probe origins (no credentials, paths, or query).
  - Password remains memory-only until Save; `consume`/clear after form consumes it; never put it in URL, console, analytics, or route.
- **Edit mode (`/servers/:id`):**
  - Shows fields: Name, Server address, Username (default `opencode`), Password row shown as **“Saved · Replace”** with button `Replace password`; tapping reveals new password field (obscured, paste button, eye toggle). Current password is never displayed. Existing URL/password may be used for Test without re-entering.
  - Buttons: `Test connection`, `Save changes`; destructive text button `Remove server` (confirm dialog) at bottom; if URL changed and saved, clear cached status and reconnect.
- **Manual form fields:**
  - `Name` (text; optional on add → suggested from hostname; required on edit? blank accepted and fallback).
  - `Server address` (text/url; placeholder `http://127.0.0.1:4097`; accepts pasted pairing JSON here: intercept paste before inserting, parse via same path, clear field and never display the JSON; supports `http://` loopback and `https://`; rejects other schemes/credentials/paths beyond optional `/api`). Helper: **“The address OpenCode prints when it starts.”**
  - `Username` (default `opencode`; blank treated as `opencode`; editable for compatibility).
  - `Password` (obscured password input, `autocomplete="off"`, spellcheck false; paste button strips whitespace and optional leading `server password ` prefix; eye toggle reveals in Geist Mono; helper **“Printed by OpenCode when it starts. It changes on restart unless OPENCODE_PASSWORD is set.”**).
  - **Remember password:** native checkbox **“Remember the password on this computer”** (unchecked by default; `rememberPasswords` setting defaults false) with one-line note **“Keeps the password in this browser.”** Shown on the connect form in both pairing and manual modes. When off, secrets stay in tab-scoped `sessionStorage`; when on, they persist in `localStorage`. Turning the option off moves the secrets map into `sessionStorage` and deletes the local copy.
  - **Cleartext warning:** when URL is `http://` and non-loopback, show attention Notice **“This connection isn’t encrypted.”** body **“Anyone on this network could read your password and conversations. Use HTTPS, or allow this unencrypted connection for this computer.”** plus checkbox/switch `Allow unencrypted connection` required before Test/Save; if not allowed, block with inline message.
  - **Test connection / Save:** Save and connection test can run together; `Test connection` probes `/api/info` with Basic auth using current fields and shows verdict block:
    - success: success check + **“Connected · OpenCode 2 · v<version>”** + optional product name from `/api/info`; Secondary **“This computer will use <origin>.”**
    - 401 with empty password → attention notice **“This server requires its password.”** focus password field.
    - 401 with password → attention notice **“Password rejected. Copy the current server password from the server output. It changes on every restart unless OPENCODE_PASSWORD is set.”** select password text.
    - 404/incompatible → attention **“This doesn’t look like an OpenCode 2 server.”**
    - 503 → attention **“Server is starting — retry in a moment.”** (auto-retry once when `retry-after` ≤ 5s, otherwise manual).
    - network/timeout → attention **“Could not reach the server. Check the address and that OpenCode is running.”**
    - invalid address/scheme → attention **“Enter a valid http:// or https:// address.”**
    - TLS/other → attention **“Couldn’t connect securely to this server.”** with collapsible Details (sanitized error).
  - `Save and connect` on add: runs probe with entered values; on success saves profile (id uuid; `name` fallback host or `Computer`; normalized origin; username; password stored securely) and navigates `/home` (or intended route). On failure stays on form and shows verdict. Allow **“Save anyway”** link only after a failed probe? Native has Save anyway; for security and honesty, allow saving without successful check only if fields are valid and cleartext consent granted; saved profile status `Not checked`/`Offline`; label **“Save without testing”** as text action under error. On edit, saving changed address/password also re-probes unless `Save without testing`.
  - Pinned bottom primary on mobile-like layout: `Save and connect` (add) / `Save changes` (edit). In pairing success state primary becomes enabled and saves with probed credentials.

**States:** idle; reading clipboard; pairing parsing; checking candidates (per-address progress/verdicts); linked/pairing success; pairing failure; manual form; testing (button spinner); test success/failure; saving; saved/redirect; 401 explainer; cleartext consent; server incompatible; network offline.

**Storage:** profile metadata (`id`, `name`, `url`, `username`, `createdAt`) in local app storage (`localStorage`). Passwords never in React context debug logs; persisted separately in tab-scoped `sessionStorage` by default, or `localStorage` only when **Remember the password on this computer** is checked (see §10.1). If storage write fails, show attention notice **“Couldn’t save this server on this computer.”** with details.

### 5.4 A4 Home / Conversations (`/home`)

**Purpose:** live overview of running work, decisions waiting, and recent conversations.

**Top bar:**
- Left: brand wordmark/mark + title **“Conversations”** (LargeTitle or Title; use LargeTitle inside scroll header if native style, top bar uses Title 22).
- Right icon buttons (48 hit): `search` → `/conversations?focus=search`; `settings` → `/settings`.
- Below title: server chip row (small pill with laptop icon + active profile name e.g. `laptop` + status dot; chevron) opens **Server switch sheet**; optional compact `Requests` chip with count badge when pending permissions/forms > 0 → `/requests`.

**Filter pills row (horizontal, 8px gap):**
- `All projects` (selected default) and `Running · N` (shown when active count > 0; toggles running-only filter); optionally `All projects` remains the only pill when N=0. Pills height 32, radius pill, surface2 selected with accent text/border; unselected surface1/transparent text2.
- Search/filter state persisted in memory only; returning from session preserves filter.

**Content sections (scroll):**
1. **Right now** (only if there are running sessions or pending permissions/forms):
   - Section label `Right now` (Label, text2, 13/18) with count or `Requests` link if pending.
   - **Needs your decision cards** for pending permission/form items (max 3 here; “View all” → `/requests`). Card surface2, radius 22, padding 16, 3px attention left edge; icon tile + title **“Needs your decision”** (Headline); line = resolved permission title e.g. **“Run `npm test` in neon-breaker?”** or form title; mono resource preview (1 line ellipsis) if permission; buttons row: `Deny` (secondary/attention text) and `Allow once` (primary tonal/accent), `Details` text link → opens permission review sheet (or form renderer). Buttons disabled/busy after press; errors shown inline/toast. For forms, primary `Answer` instead of allow/deny.
   - **Running rows** for active sessions not already represented by a decision card (or each running session): mark/icon + title (RowTitle) + project name Secondary + live spinner/dot + elapsed time (from `time.updated` or execution start tracked in store; static if reduced motion). Tap → `/session/:id`. Subtitle status: “Working…” / “Waiting for you…” / “Stopped”.
2. **Recent**:
   - Section label `Recent`.
   - Rows min-height 64: agent mark (44), middle title (RowTitle, 1 line ellipsis) + supporting line Secondary `project name · relative time` (e.g. `my-app · 2 min ago`); trailing status mark/dot: amber dot if failed/needs attention? Use outcome: `failed` → attention warning icon; `interrupted` → stop icon text2; running → accent spinner; idle → no icon. Tap → `/session/:id`.
   - Relative time: `<1m` “just now”, `<60m` “N min ago”, `<24h` “N hr ago”, `<7d` “N d ago”, else short date (`Dec 22`). Update every 60s.
   - Optional preview text from last message is **not available in Session.Info**; do not invent it. The supporting line holds project basename + relative time only.
   - Pagination: first page 50 sessions from server; if cursor.next exists or more sessions, show footer button.
3. **Footer bar:** full-width text/contour row **“All conversations <total> ›”** (count known loaded/total; if server doesn’t provide total, use loaded count and no `+`), opens `/conversations`.
4. **FAB:** circular 56px accent button with plus icon, bottom-right of column (16px inset above bottom); opens `/new`; shadow floating. Hidden while a sheet is open? Keep behind scrim.

**Home states:**
- Loading first load: header + 4 skeleton rows; no spinner-only screen.
- Empty (connected, zero sessions, no pending): centered empty mark `message`, title **“No conversations yet”**, body **“Start a conversation and it will show up here.”**, primary `Start a conversation` → `/new`. Keep header, hide Right now/Recent.
- No search results / Running filter empty: show compact empty card **“No running conversations”** with `Show all` link; keep Recent hidden or unfiltered accordingly.
- Error loading sessions: notice **“Couldn’t load conversations.”** + `Retry` + `Details`; if cached data exists keep visible stale with banner.
- Offline: banner **“Can’t reach the server — retrying…”** + `Retry now`; cached list dimmed; disabling actions that need server except opening cached conversations (read-only offline if message cache present — show offline notice in chat).
- 401: global password-changed banner; no retry storm; cached list dimmed.
- SSE reconnect: on `server.connected` refetch sessions, active sessions, pending permissions/forms, then apply live events. No duplicate rows (dedupe by id).

### 5.5 A5 All conversations (`/conversations`)

**Purpose:** full session list with search/pagination.

**Layout:**
- Top bar: back arrow, title **“All conversations”**, search field/pill directly below header (autofocus when `?focus=search`): icon search, placeholder **“Search conversations”**, clear button when non-empty. Uses `GET /api/session?search=<query>&limit=50&order=desc` with 250ms debounce; query whitespace trimmed; empty query loads all.
- Filter pills: `All` (default, parentID=null root sessions), `Running · N` optional. (Keep simple; archived not included.)
- Row anatomy same as Recent, plus status/outcome text in Secondary line when useful (`project · failed`).
- Server pagination: `Load more` button when cursor.next; spinner while loading page; if no results for search, empty **“No conversations match ‘<query>’.”** with `Clear search`.
- Tapping row opens `/session/:id`.

**States:** initial loading skeleton; empty (no sessions at all) same copy + CTA `Start a conversation`; search loading (small inline spinner in field, keep old results dimmed or skeleton rows); no matches; error notice `Retry`; offline stale banner; load-more error inline with Retry; 401 banner.

### 5.6 A6 New conversation (`/new`)

**Purpose:** choose project, optional agent/model, write first prompt; create session and send.

**Layout (max 760, full height column):**
- Top bar: back arrow, title **“New conversation”**, optional project chip/button on right? Project selector row under top bar:
  - Pill/row button with folder icon, current project basename + chevron, Secondary path below/inside; opens **Project sheet** listing projects from `GET /api/project` (basename as title, canonical path Secondary monospace; selected check). Projects with no `name` use basename(canonical). Default project: last selected project if still present, else project whose `canonical` contains current workspace? In desktop app, choose first project returned with valid canonical path; if list empty show error.
  - Project sheet states: loading skeleton rows; empty **“No projects found on this server.”** + Retry; error notice; selection persists locally.
- Body empty area: subtle hero mark/icon + title **“What should we work on?”** (Title) + Secondary line **“Messages go to the selected project on <server>.”**; if draft restored, show draft in composer (don't lose typed text across navigation within app).
- Composer at bottom (reuse shared `Composer` from B contract or shared component built by parent): placeholder **“Ask OpenCode…”**; left `+` attach; approval shield chip; model chip showing **“Server default”** (or draft default model name if a local default is saved) opening ModelPicker in **default/new-session** mode; mic button shows unavailable notice (same as B); primary Send.
- **First send flow:**
  1. Validate non-empty text or attachments; if no project loaded, disable with helper.
  2. `POST /api/session` body `{title: derived from first line of prompt truncated to 80 chars? or omit and let server generate; location:{directory: project.canonical}, agent?: localDefaultAgent || undefined, model?: localDefaultModel || undefined}`. Spec: omit `title` (server derives/titles) to avoid inventing title logic; pass agent/model only when local defaults exist and are valid choices.
  3. On success navigate replace to `/session/:id`, then submit prompt via shared session store `sendPrompt` (text + files, `delivery:"steer"` default). If prompt POST fails, session still exists: open chat with draft restored and attention notice **“Conversation started, but the message wasn’t sent.”** + Retry.
  4. If create fails: stay on `/new`, show inline composer error banner with Retry; draft preserved.
- **States:** loading projects; no projects/error with Retry; ready; sending (button spinner, inputs disabled except cancel?); create error; prompt error; 401 banner; offline notice and disabled send (draft kept).
- Draft persistence: text and attachments kept in shared store/localStorage keyed `draft:new`, cleared on successful send or explicit discard.

### 5.7 A7 Server switch sheet & profile chip

Bottom sheet (max 560): title **“Servers”**; active profile highlighted with check; each row name + sanitized origin + status; `Add or manage servers` text action → `/servers`; tapping another profile selects it, probes `/api/info`, on success switches active profile, closes sheet, refreshes all data; on failure keeps sheet open and shows attention notice with reason + `Edit server` action. Offline current profile can still open cached screens.


---

## 6. Group B — conversation, streaming, tool cards

### 6.1 B1 Conversation screen (`/session/:id`)

**Purpose:** read and drive one OpenCode session in real time.

**Data loading:**
- On mount: fetch `GET /api/session/:id` and paginated `GET /api/session/:id/message?order=desc&limit=200` (follow `cursor.previous` until exhausted or a safety cap of 10 pages / 2000 messages; reverse to chronological) in parallel; fetch `GET /api/session/:id/inbox` and `GET /api/session/:id/permission` + `/form` for hydration; mark viewed with `POST /api/session/:id/view {idle: lastIdle||Date.now()}` best-effort.
- Subscribe via shared global SSE store; filter events for this session.
- Refresh on reconnect: re-fetch session, latest messages, inbox, permissions, forms; merge (do not drop optimistic pending items until server confirms/cancels).
- Cache last loaded messages per session in memory (and localStorage summary optionally) to show stale read-only cache when offline; show offline banner.

**Layout (column max 760, full height):**
1. **Header card** (sticky top, surface2/radius 22 or top-rounded card, padding 12–16):
   - Left: back arrow (48 hit) → `/home` (history back if entered internally; fallback `/home`).
   - Middle: title (Headline/RowTitle 16/22, ellipsis; while loading skeleton bar; fallback **“Conversation”**; untitled session fallback `session.title` or first prompt snippet from loaded messages or **“New conversation”**), supporting line Secondary `project basename` + optional agent/model label.
   - Right: `changes` icon button (file-diff) → `/session/:id/changes`, with small badge count if session diff loaded >0 or after user opened; `…` overflow button opens Conversation actions sheet.
   - Pending decisions indicator: if pending permissions/forms >0, show small amber pill/button `N waiting` opening `/requests` or the pending sheet.
   - Offline/reconnecting sub-banner under header if needed.
2. **Transcript scroll area** (flex 1, padding horizontal 16, top 16, bottom 16, scrollable; keep scroll position on reload; `overflow-anchor` not relied on—manage scroll):
   - Empty session (zero messages, idle): centered mark + title **“Start the conversation”**, Secondary **“Ask OpenCode to inspect, change, or explain something in <project>.”**; composer stays at bottom.
   - Chronological message items per §6.2–6.5.
   - **Jump to latest ↓** pill (surface2, radius pill, shadow) floats bottom-right/center above composer when user is scrolled up more than ~240px from bottom; tap scrolls to bottom; hidden at bottom. Auto-follow new streaming content only when user is within 80px of bottom (or after user sends own message); never yank scroll while reading.
   - **Pending permission/form inline cards** appear at arrival position; permission asks also auto-open review sheet when tab/window is foregrounded, session is open, and no other sheet is open (one auto-open per request ID; never re-open after user dismisses).
   - **Failed reply notice** appears inline at the failed assistant message: attention Notice **“Reply failed”** + sanitized error message (Secondary, expandable Details) + actions `Try again` (resend last user prompt) and `Switch model` (opens Switch model overlay with retry hook; D). Also `Continue` for interrupted/length? If finish=`length` or stream cut, offer `Continue` which sends prompt `Continue from where you stopped.`? Native release mentions Send again or Continue. Spec: for finish `length` or network drop, notice offers `Try again` (resends last prompt) and `Continue` (sends `"Continue"` prompt). For explicit stop by user, quiet notice **“Stopped”** only, no retry framing. For `content-filter` show **“Reply stopped by the provider.”**
3. **Composer dock** (sticky bottom, surface background with top hairline or fading edge, padding 12–16):
   - Pending sends strip (§6.6) above the input.
   - Error notice if last send failed (text preserved).
   - Composer box (§6.7).

**Conversation actions sheet (B):** bottom sheet title session title; rows: `Rename` (inline dialog/field with Save/Cancel → `PATCH /api/session/:id {title}`), `Changes` → `/session/:id/changes`, `Delete conversation` (attention; confirm **“Delete this conversation?”** body **“This deletes the conversation and its messages from the server. It can’t be undone.”**; `DELETE /api/session/:id` → `/home`), `Close`. No Share/Fork/Export actions.

**Header/detail loading states:**
- Session fetch 404 (`SessionNotFoundError`) or deleted: full-screen empty state **“Conversation not found”** + body **“It may have been deleted on the server.”** + `Back to conversations`.
- Authorization 401: global banner; header/body stale dimmed; retry stops.
- Other error: notice **“Couldn’t open this conversation.”** + `Retry` + `Back`.
- Loading: header skeleton + 4 transcript skeleton blocks; composer disabled with placeholder **“Loading conversation…”**? Keep composer hidden/disabled until loaded; if user types before ready, preserve draft (store per session) and show it once loaded.

### 6.2 Message variants and rendering

Render by message `type` (live `Session.Message.Info` union): `user`, `assistant`, `synthetic`, `system`, `skill`, `shell`, `agent-switched`, `model-switched`, `location-switched`, `compaction`, `idle`.

**User message:**
- Right-aligned bubble (max 84% width), accent-tinted fill (accent @ 12–16% on surface2; text1), radius 20 with tail corner 6 bottom-right; padding 12×16; Body 16/24 preserving line breaks. User messages never use colored speech-bubble tails.
- Attachment chips above/below text: file icon + name (Caption/Label), optional thumbnail for image data/uri; tapping image opens lightbox overlay.
- Timestamp Secondary text3 shown on hover/secondary line only if metadata present; optional copy action via hover menu (`Copy text`) using clipboard; copied toast/check.
- Failed/pending optimistic user message: local pending bubble at 0.6 opacity with clock icon and status text `Sending…`; if prompt request fails, bubble shows attention `Not sent` + `Retry`/`Discard` actions and text remains in composer until resolved? Spec: on send failure, remove optimistic bubble and restore text/files into composer with inline error **“Couldn’t send this message.”** + `Retry`; avoids duplicate.

**Assistant turn / step grouping:**
- A turn is the sequence of assistant messages between user messages, visually grouped as agent activity on the left (no bubble container; full-width within gutter). Each assistant `step` message gets rendered as content blocks in original `content` array order:
  - `reasoning` block → folded **Reasoning** row (icon `sparkles`/brain, label `Thought` / `Thinking…` while streaming, duration if `time.completed`), Body Secondary preview hidden by default; tap toggles expanded reasoning text (markdown/plain mono optional; use Body 13/20 text2). Streaming reasoning auto-updates label `Thinking…` + live caret; collapsed by default when completed, expanded while streaming? Spec: while running show 2-line preview shimmer/stream; after completion collapse to one row (unless user had manually opened it; remember per message id).
  - `text` block → Markdown render (§6.4), streaming text with blinking caret (static under reduced motion), no bubble; paragraph spacing 8, width full. Text block may be followed by tool blocks in same assistant message.
  - `tool` block → tool card/row (§6.3).
- Between steps, tool groups/step dividers: render assistant messages sequentially with 12px vertical gap; no extra “step” chrome unless consecutive tool calls grouped into a step summary (below). If a turn ends with an `idle` message, handle per below.
- **Running indicator:** while execution active and no assistant content exists yet, show step row with spinner + **“Working…”** / **“Thinking…”**; once text streaming, show inline streaming caret and composer Stop; while tool running, tool row spinner. A subtle running accent glow border on composer (breathe 1600ms; static accent border when reduced motion). No full-screen blocking spinner during streaming.
- **Retry scheduled (`session.retry.scheduled`):** inline notice on the in-flight step **“Retrying in Ns…”** + Secondary error summary; countdown from `at` or label with attempt number; replaced when text/tool arrives or execution ends.

**Synthetic / system / skill messages (`TranscriptNotice`):**
- Full-width quiet card, transparent/ground fill, 1px hairline (hairline @ 0.5 opacity allowed), radius 12, padding 12×8; 16px leading icon + Label header + collapsed 2-line Secondary preview; tap toggles full text (200ms size/fade; instant reduced motion). Keys per §13.
  - `synthetic`: `sparkles` icon, header = `description ?? "Context added"`.
  - `system`: `sliders`/`info` icon, header = `description ?? "System update"`.
  - `skill`: `bolt` icon, header `Skill · <name>` with name in Mono chip.
- Unknown future message type: generic notice **“Server message”** with pretty JSON in expandable details; never crash/drop.

**Switched markers (`agent-switched`, `model-switched`, `location-switched`):**
- Centered divider row: hairline line — pill — hairline; pill surface2/surface1 with hairline border, padding 4×10, radius pill; 14px icon + Label text2:
  - model: `Model → <model display label>` (append ` · <variant>` if variant); tooltip/detail shows `previous` if present.
  - agent: `Agent → <agent>`.
  - location: `Moved → <basename of location.directory>`.
- Vertical padding 12 top/bottom (24 rhythm); no entrance animation.

**Shell messages (`shell`):**
- Render as shell tool card (reuse ToolCard): header `Shell · <command>` (command mono ellipsis), status from `status`/`exit`:
  - `running` → spinner + `Running…`
  - `exited` exit 0 → success check + `exit 0`
  - `exited` non-zero → attention warning + `exit <n>`
  - `timeout` → attention `Timed out`; `killed` → attention `Stopped`
- Body: output preview mono 13/19, ~6 lines (or 200px) collapsed; `Show all` expands; `truncated` caption when `output.truncated`; copy output button. Live events `session.shell.started/ended` merge into messages; if only event exists, temporary card until hydration.

**Compaction messages:**
- `running`: centered marker pill with spinner **“Compacting conversation…”** (ignore `session.compaction.delta`).
- `completed`: TranscriptNotice with `compress` icon, header **“Context compacted”**, preview first lines of summary; expanded renders summary Markdown.
- `failed`: TranscriptNotice in attention tone, header **“Compaction failed”**, body error message.

**Idle messages (`idle`):**
- `outcome: succeeded`: typically no visible row; if execution ran and finished, ensure running indicator clears and turn ends with quiet bottom spacing. Optionally show nothing.
- `outcome: interrupted`: quiet centered or inline notice **“Stopped”** (icon stop) once. Do not label as failure, do not offer retry by default for user-initiated stop; if interrupted reason `shutdown`/`superseded`, still **“Stopped”** + Secondary reason text.
- `outcome: failed`: inline **“Reply failed”** notice with `error` detail and actions per §6.1.

### 6.3 Tool-call cards

Each `tool` content block renders as a compact card/row (surface1 or surface2 1–2px distinction, radius 14–18, padding 12; hairline border). Grouping:

- Consecutive tool calls in one assistant message (or consecutive assistant steps with only tool calls and no assistant text between) form an **activity group**:
  - If group contains ≥2 shell/command-like calls (`shell`, `bash`, `execute`, `command`, etc.), show collapsible header row **“Ran N commands”** (or `Ran 1 command` if group has one shell? Use individual row for 1 tool) + optional summary preview line (first command) + elapsed time (sum/max of durations, formatted `1.2s`, `3s`, `1m 4s`) + chevron; expanded shows each tool row; collapsed shows header + optionally first/last command preview. Default collapsed while long group? Reference: running group expanded or summary visible; completed groups collapse to summary, current running group expanded. Spec: **active/running group expanded; completed group collapsed by default**, remembering manual override per message id.
  - Non-shell tool calls render as their own tool cards (or grouped under header if >2 read/search? Keep simple: each own card; shell commands grouped by step).
- **Tool row/card anatomy:**
  - Leading status/icon: streaming `loader`; running spinner (accent); completed `check` in success (or tool icon default); error `warning`/`x` in attention.
  - Title text Label/RowTitle 14? Use Label 13/18 weight 500 or RowTitle 16? Keep compact Body/RowTitle: use 14px? Not in type scale → use **Label 13/18** for compact tool row title, Headline 16/22 for expanded card title. Do not invent 14px.
  - Human title:
    - `shell`/`bash`/`command`: `Ran command` + mono command preview (one line ellipsis) when collapsed; expanded header `Shell · <command>`.
    - `read`: `Read <basename>`; `edit`: `Edited <basename>`; `write`: `Wrote <basename>`; `grep`/`search`: `Searched <pattern?>`; `glob`/`list`: `Listed files`; `webfetch`/`fetch`: `Fetched <host/path>`; `websearch`: `Searched the web`; fallback: humanized tool name + optional basename. Always show raw tool name in expanded details mono.
  - Status badge/caption: `Streaming input…`, `Running…`, `Done` (+duration if timestamps), `Failed`.
  - **Streaming input:** while `state.status === "streaming"`, show tool row with loader + `Preparing…` and mono raw JSON preview (last 2 lines, not parsed); no expandable output yet.
  - **Running:** show input summary (command/path) + for shell maybe metadata output if `state.metadata` has progress text; if metadata contains `output`/`stdout`/`progress` strings, show capped preview; never dump arbitrary metadata as UI; expandable `Details` shows formatted JSON metadata.
  - **Completed:** show primary input summary and output preview:
    - Text content extracted by joining `content` entries of type `text` with newlines; file entries shown as file chips (`name ?? uri`). Preview mono 13/19 max ~6 lines/200px in surface1/ground inset radius 14; `Show all` expands full output (can be long; scroll max 360px); empty output shows Secondary `No output`.
    - Copy output icon button; copied state check for 2s + toast optional.
  - **Error:** attention surface/border tint; error message from `state.error.message` (Secondary) + optional code/status in Details; content preview if present; no red.
  - **Expand/collapse:** completed compact rows can expand to full card showing input JSON/command, output, metadata, timestamps; active rows expandable too. Use chevron. Persist expansion in component state only.
  - **Source chip / scroll target:** permission source `{type:"tool", messageID, id}` scrolls and briefly highlights matching tool card (`data-tool-id`), flash 300ms attention/success; if message not currently loaded, load more/first and then scroll.
- `session.tool.called/success/failed/progress` events update the in-flight tool block keyed by `assistantMessageID` + tool `id`; `input.delta` accumulates raw string shown as preparing preview until `called` gives parsed input; `progress` replaces metadata wholesale. Late duplicates after refetch must not duplicate cards (key tool call id).

### 6.4 Markdown rendering

- Assistant `text` supports CommonMark + GFM tables/task lists/strikethrough/autolinks. Implement with `react-markdown` + `remark-gfm` and custom renderers using tokens; no raw HTML execution (`skipHtml`).
- Inline code: Geist Mono 13/19, padding 1px 4px, radius 4, surface3/inset background, text1.
- Fenced code blocks: container surface1/surface3, radius 14, header row with language label (Caption text3) + `Copy` button; code Mono 13/19, horizontal scroll if long, padding 12; syntax highlight optional light tokenization only using `codeKeyword`/`codeString`/`codeType`; unknown tokens text1. Streaming code fence (unclosed) still renders as code block.
- Links: accent colour, underline on hover; open externally via `window.open(url, "_blank", "noopener,noreferrer")`; only http/https/mailto allowed; show URL in title tooltip.
- Blockquotes: 2px hairline border-left + padding-left 12, text2. Horizontal rule hairline. Tables hairline borders, Label header, wrap in horizontal scroll container.
- Streaming markdown: if a streaming delta ends mid-syntax, render best-effort; catch render errors and fall back to plain text preserving content. Add caret via CSS `::after` on last streaming paragraph/block (no DOM mutation that breaks selection).
- Selection/copy: users can select transcript text; copy message action on hover/context menu for assistant text (`Copy` button near message footer). Do not auto-scroll when selecting.

### 6.5 Streaming event projection (B)

Project assistant state from live `/api/event` envelopes (payload fields in §11.4):
- `session.step.started`: create/replace in-flight assistant message for `assistantMessageID` (agent, model), status streaming; if a message with same ID exists from hydration, mark in-flight and update agent/model.
- `session.text.started` / `session.text.delta` / `session.text.ended`: maintain text blocks per `(assistantMessageID, ordinal)`. Deltas append; `text.ended` replaces with authoritative full `text`; mark block complete. (Delta events have no `durable`.)
- `session.reasoning.started/delta/ended`: same for reasoning blocks (render folded); `ended` carries authoritative text.
- `session.tool.input.started/delta/ended` + `session.tool.called`: create/prepare tool block keyed call `id`; `input.ended` sets raw input text; `called` sets parsed `input`, `executed`, state `running` (or state from payload).
- `session.tool.progress`: replace tool `metadata` on running state.
- `session.tool.success` / `session.tool.failed`: set tool state `completed`/`error` with content/error/metadata; reorder? preserve original order (tool block order by input.started/called arrival).
- `session.step.ended`: set finish, cost, tokens, files, complete timestamps for that assistant message; mark streaming done.
- `session.step.failed`: set assistant message error/finish and failed state; show failed reply notice; clear in-flight.
- `session.execution.started`: mark session running/busy (start timer); `session.execution.succeeded`: clear running after step ended; `session.execution.failed`: clear running + show failure notice with error; `session.execution.interrupted`: clear running + show **“Stopped”**.
- `session.status`: if `{type:"idle"}` clear busy; `{type:"busy"}` mark busy; `{type:"retry", ...}` show retry scheduled notice (attempt/message/next).
- `session.retry.scheduled`: show retry countdown in active step.
- `session.model.selected`/`session.agent.selected`: update session header/chip/model display; if marker messages aren't returned by hydration yet, optionally append local marker? Prefer refetch or append a local marker once from event, dedup when server message appears by id. Spec: do not synthesize transcript markers from events unless event payload includes no message id; instead update session state and rely on refetch after turn end; for live UX append a transient marker keyed `event:<evt.id>` and reconcile on next message refetch (remove transient markers when real ones exist). Simpler: append local marker immediately with event id key `evt:<id>` and keep alongside server markers? Could duplicate on reload; acceptable temporary. We'll specify append marker once and on session refetch rebuild from server messages, avoiding duplicates.
- `session.compaction.started/ended/failed`: update compaction state in in-flight or append synthetic message if needed; on ended/failed refetch messages to reconcile; ignore deltas.
- `session.inbox.*`: update pending strip state (§6.6); `enqueued` adds item, `delivered/cancelled` removes with 150ms fade, `delivery.changed` flips status.
- `permission.asked/replied`, `form.created/replied/cancelled`: update approvals store (C) and transcript cards; do not duplicate.
- `session.shell.started/ended`: upsert shell message; merge on later message refetch.
- `session.created` (for new sessions): add to session list; `session.renamed`: update title; `session.deleted`: remove and if open navigate home + toast; `session.moved`: update location/project line.
- Ephemeral deltas arriving for unknown assistantMessageID: create placeholder assistant message with id and accumulate; if events arrive after turn ended but before refetch, dedupe by block ordinal.
- After `execution.succeeded/failed/interrupted`, schedule a silent re-fetch of messages after 500ms (or rely on end) to reconcile projection with server persisted projection; merge carefully not to flicker: replace only if no active streaming; preserve scroll.
- Reconnect hydration: re-fetch messages + session + inbox + pending permissions/forms; drop any in-flight ephemeral assistant draft that is not running; for running sessions refetch and continue applying events. If messages endpoint lags while running, keep projected draft keyed by active assistantMessageID from `session.step.started` if events resume.

### 6.6 Pending sends strip (inbox + offline drafts)

Single strip above composer, right-aligned column max width ~84%:
- Sources: server inbox items from `GET /api/session/:id/inbox` + events, plus offline queued local drafts (if message send attempted offline or user chooses queue while offline) stored locally per session.
- Item bubble like user bubble but smaller radius 14, surface1/surface2 with hairline border, padding 8×12; top line status Secondary with icon; body text max 2 lines ellipsis; tap opens **Pending send actions** sheet (bottom sheet).
- Status mapping:
  - offline local draft: `clock` icon + **“Queued — will send when reconnected”**.
  - inbox item `type:"user"`, `delivery:"steer"`: `bolt` + **“Sending at next step”**.
  - inbox item `type:"user"`, `delivery:"queue"`: `hourglass` + **“Waiting for this run to finish”**.
  - inbox synthetic/compaction/move: `sparkles` + **“Context update pending”** (not editable).
- Actions sheet for local draft: `Edit` (restores to composer, removes strip item), `Discard` (attention; confirm **“Discard this queued message?”** body **“It hasn’t been sent.”** buttons Cancel / Discard). For server user inbox item: show only the alternating delivery row — if `steer`, row **“Wait for this run”** → `PATCH /api/session/:id/inbox/:inboxID {delivery:"queue"}`; if `queue`, row **“Send now”** → same patch `{delivery:"steer"}`; `Cancel` → confirm **“Cancel this pending message?”** body **“It won’t be sent.”**, `DELETE /api/session/:id/inbox/:inboxID`; 409 already delivered → toast **“Already delivered”** and refresh inbox/strip; 404 → refresh. No reorder, no edit for server items (Cancel returns text to composer as draft? Spec: after cancel succeeds, insert the cancelled text into composer if composer empty? Native does; implement: restore cancelled text as local draft in composer if composer text is empty, otherwise leave cancelled and toast). Synthetic/compaction/move item: no actions except maybe `Cancel` for pending context update? Server supports DELETE all inbox; allow Cancel with confirm; no edit.
- Removal on `inbox.delivered/cancelled`: 150ms fade then remove (instant reduced motion).
- Offline flush: when connection returns and session is idle/loaded, send local queued drafts in order with `delivery:"steer"` (or queue if current turn running? Use `steer` default); on failure keep draft with `Not sent` attention status and toast. Avoid double-send with an idempotency client `id`? Live prompt body accepts client `id`; generate id for queued draft and reuse on retry to avoid duplicate; 409 reuse conflict means already admitted → treat success and drop draft, refresh inbox.

### 6.7 Composer

Container: surface2, radius 26, padding 8–12, hairline border; busy/running border becomes accent 1.5px with glow (static if reduced motion). Layout:
- Top row (when attachments exist): attachment chips with remove `×`; max 5 attachments; image thumbnail 40px or file chip; total size check 20MB each.
- Textarea: auto-grow 1–8 lines (min 24px line, max ~180px then scroll), placeholder **“Ask OpenCode…”** (Body 16/24 text2 placeholder), no border/background, `Enter` sends (unless Shift+Enter newline or IME composing), `Cmd/Ctrl+Enter` also sends? Keep Enter send; Shift+Enter newline; disable Enter-send when settings reduce? no.
- Action row (gap 8, height 40):
  - Left: `+` attach icon button (hidden `<input type="file" multiple accept="*/*">`; reads files via FileReader as data URL ≤20MB; attach files to prompt body `files:[{uri:"data:<mime>;base64,...", name}]`; if too large show notice **“Files can be up to 20 MB each.”**; errors alert; remove on chip). No native file dialog dependency required.
  - Approval chip: small pill/button with shield icon + `Approvals` (or pending count `Approvals · N` with amber dot when pending); tap opens `/requests` when there are pending items, otherwise opens a small info popover/sheet **“Approvals”** text **“OpenCode asks before running sensitive tools. You can answer requests here or on the Requests page.”** + `Open requests` action. Keep no fake setting.
  - Model chip: `agent`/`cubes` icon? Use `sparkles`/`bot`? Display `modelDisplayName(session.model)` from model catalog if loaded else raw `id`, or **“Server default”** for new session; chevron down; opens ModelPicker overlay in session mode. Label ellipsis at 180px. While running or changing model, selection disabled? Model can be changed mid-session per server; allow when idle or running (next turns), disable only while POST in flight.
  - Right cluster:
    - Mic icon button: on desktop **never fakes transcription**. Tap opens small sheet/popover: title **“Voice typing”**, body **“Voice typing isn’t available on this computer yet. Speech capture needs a desktop speech engine.”**, action `Voice settings` → `/settings/voice`, `Close`.
    - When idle: Send button 40×40 accent filled round (radius pill or 14?) with arrow-up/send icon, disabled when text trim empty and no attachments. Native may hide send until text; spec: show disabled at 0.38 when empty.
    - When busy: Stop button (40px, surface3/attention tonal, square icon, label accessible “Stop”) + Send button (accent filled) side by side. Send while busy calls prompt with `delivery:"steer"` (default). Stop calls `POST /api/session/:id/interrupt`; while interrupt request in flight show spinner and disable Stop; on success status clears via events; if response `{interrupted:false}` and still busy, show toast **“Nothing to stop right now.”** and refresh active state.
    - Queue/menu affordance while busy: small chevron-down button (attached to Send or next to it) opens popover/menu: `Send now — steers the current run` (same as Send) and `Queue for after this run` (send `delivery:"queue"`); clicking outside closes. While idle this menu affordance is absent.
- Drafts: per-session text + attachments persisted in shared store/localStorage; restore on return; Clear on successful prompt response (inbox admission) or when server rejects? On rejection keep text; show inline Notice attention **“Couldn’t send this message.”** + `Retry`; map 409 conflict to already delivered/drop draft + refresh; 401 banner; 404 session gone.
- Sending flow: optimistic pending strip? When prompt POST returns inbox item, add to pending strip (or rely on SSE `inbox.enqueued`); Show `Sending…` briefly if network slow; clear composer immediately on success response; if network error, keep draft in composer AND show inline notice (don’t create duplicate offline queue automatically; separate optional queue action not needed—strip offline drafts only when offline send invoked: spec: if navigator/connection store is offline when Send pressed, queue local draft with status “Queued — will send when reconnected” instead of failing; if online send fails, restore to composer + notice).
- Keyboard handling: `Escape` closes sheets; focus not trapped except modal dialogs/sheets (focus trap + restore focus). Composer remains at bottom; on small-height windows transcript scrolls.

### 6.8 Conversation screen states summary

| State | Presentation |
|---|---|
| Loading session + messages | header skeleton, transcript skeleton blocks; composer disabled/hidden |
| Loaded empty | hero empty + composer |
| Loaded with messages | transcript timeline; composer |
| Running/streaming | live text caret, tool spinners, Stop+Send, composer glow, jump pill if scrolled up |
| Reconnecting offline | banner under header + stale transcript dimmed, composer disabled except draft editing; reconnect refetch |
| 401 | global password-changed banner, actions paused |
| 404 | not found empty with back |
| Load error | notice + Retry + Back |
| Send error | inline notice above composer + draft preserved |
| Permission pending | inline card + auto sheet (C) and pending pill |
| Form pending | inline card + auto sheet (C) |
| Failed reply | inline failed notice with Try again / Switch model |
| Empty inbox | strip hidden |
| Inbox items | pending strip + actions sheet |
| Long transcript | jump-to-latest pill; no virtualization required initially, but render performant (memoized message components) |


---

## 7. Group C — diffs, permissions, approvals, forms

### 7.1 C1 Requests hub (`/requests`)

**Purpose:** one place for every pending permission or form across recent/active sessions.

**Layout (max 760):**
- Top bar: back arrow → `/home`; title **“Requests”**; optional refresh icon when list loaded (manual re-poll).
- Sections:
  - **Needs your decision** (permissions): each card surface2, radius 22, padding 16, 3px attention left edge; header row with `shield` tiles (36px) + title = permission headline (see §7.3 mapping, e.g. **“Run a command?”** or request.message); Secondary session title + project basename (tap session name → `/session/:id`); mono resource preview (first resource, 1 line, ellipsis) if present; actions `Deny` (secondary), `Allow once` (primary/tonal), `Review` (text/link opens permission review sheet). `Allow once` sends decision immediately with spinner; `Deny` sends reject without message (no confirmation); optimistic disabled state; error inline notice; resolved card removed with 150ms fade and toast **“Allowed once”** / **“Denied”**.
  - **Questions** (forms): cards similar, leading `listChecks` tile, title = form.title, Secondary `Asked by the agent · <session title>` or `Asked by an MCP server` when `sessionID === "global"`; caption `N questions`; primary `Answer` opens FormRenderer; if answered elsewhere/cancelled remove + toast **“Already handled.”**
- Empty state: centered mark `checkCheck` or `shieldCheck`, title **“Nothing needs your decision”**, Secondary **“When the agent needs approval or asks a question, it waits here.”**; no buttons (maybe `Back to conversations` text action).
- Loading: 3 skeleton cards. Error: notice **“Couldn’t load requests.”** + Retry + Details. Offline: banner + stale data dimmed, actions disabled. 401 banner.

**Hydration/polling:** on mount and each SSE reconnect: call `GET /api/permission/request` and `GET /api/form` (live 2.1.1 endpoints; note older beta `/api/form/request` 404), then for sessions currently loaded/in active list call `GET /api/session/:id/permission` and `GET /api/session/:id/form` and merge/dedupe by id (because the global endpoints are location-scoped; see §15). Live SSE `permission.asked/replied` and `form.created/replied/cancelled` update the store immediately. Refresh on `server.connected`.

### 7.2 C2 Inline permission card

Reusable `PermissionCard` shown in Home (compact variant) and in conversation transcript at request arrival (also compact, same anatomy):
- Elevated surface2, radius 22, padding 16, 3px attention left edge (or amber hairline border + accent edge).
- Header row: `shield` icon mark 44 + text block: overline/title **“Needs your decision”** (Headline 16/22) or action title e.g. **“Run `npm test` in neon-breaker?”** where available; Secondary **“The agent waits until you answer. Nothing is lost.”** (conversation) / home variant may omit this line if space tight (still include on wide).
- Resource box: inset surface1/ground radius 14, padding 10×12, mono 13/19 resource string (first resource; if multiple show first + `+N more`), trailing `Copy` icon button copies full resource list newline-joined; toast/check.
- Action row (wrap): `Deny` (secondary/outline, attention text), `Allow once` (primary accent filled/tonal), text/outline `Always allow` when `save` non-empty? Native card shows "Always allow npm test" link; show `Always allow` secondary text action that opens review sheet scrolled to always allow or directly confirm; `Details` text button — opens permission review sheet.
- State transitions: on `Allow once`/`Deny`, button busy (`Sending…` spinner) and disable both; on 204 show resolved state briefly or remove card and toast **“Allowed once”** / **“Denied”**; 409/404 → card flips to quiet resolved **“Already handled”** / removes + refresh; other error inline attention notice **“Couldn’t send your answer.”** + Retry, keep card active.
- When `permission.replied` arrives for request from elsewhere: dismiss review sheet if open, card becomes removed/quiet, toast **“Handled elsewhere.”**.
- Permission title mapping:
  - `bash`/shell-ish: if resources non-empty use **“Run `<resource>`?”** (truncate long resource; or `request.message` if present); generic **“Run a command?”**
  - `read`: **“Read `<resource>`?”**; `edit`/`write`: **“Edit `<resource>`?”**; `webfetch`: **“Fetch `<resource>`?”**; other: **“Use `<action>`?”**; fallback when resources empty: **“Allow `<action>`?”**
  - If `request.message` present, show it as context line; title still derived from action for consistency, or use message as primary title? Native uses `permissionRequestTitle`. Spec: title derived from action+resources; `message` displayed as context paragraph below title. Good.

### 7.3 C3 Permission review sheet

Modal bottom sheet (scrim full window, sheet max-width 560, top radius 30, max-height 86vh, scrollable body, pinned action bar):
1. Handle + close button; optional back/close.
2. Header: `shield` icon tile + title (Headline or Title 22? Use Title 22 **permission title** e.g. “Run a command?” or request.message-derived; native header action title; spec use title mapping) + Secondary session/project context if opened outside its session.
3. Context line Body text2: `request.message` when present, else **“The agent wants to use `<action>`.”** If both message and title derived, avoid repeating.
4. **Resources card** key `permission-resources`: radius 14, surface1/ground inset, padding 12; list `resources[]` one row per item with leading action glyph (`terminal` for bash/shell, `file` for read/edit/write, `globe` for webfetch, `wrench` fallback) + mono 13/19 resource text selectable + row copy button on hover; cap height around 200px and scroll internally when >6 rows; if `resources` empty show Secondary `No resource specified`.
5. **Save explainer** only if `save` non-empty: Label **“Always allow would also cover”** + mono chips/rows for each save pattern in attentionSurface/hairline; helper Secondary **“Manage saved grants in Settings → Saved permissions.”** (Note: Saved-permissions management screen is not in this build; this line is copy parity from native. Since there is no Settings → Saved permissions row in our scope, change helper to **“OpenCode will remember this choice for this project.”** Do not reference a non-existent Settings screen.)
6. **Source chip** when `source.type === "tool"`: button chip `From tool call` with `code`/`terminal` icon; tapping closes sheet and asks B chat to scroll to tool call `source.id` (if session not open, navigate `/session/:id?focusTool=<id>`). If source has other type, render harmless label `From <source.type>` non-clickable.
7. **Pinned action triad** (bottom bar surface2, top hairline, padding 12–16, buttons full-width stacked 8px gap):
   - `Allow once` primary 52px (accent filled; check icon optional) → reply `decision:"once"`.
   - `Always allow` outlined 52px → opens Always-allow confirmation dialog (not immediate) → `decision:"always"`.
   - `Reject…` tertiary/ghost 52px (attention text) → expands reject flow in place.
   - While any reply in flight: all buttons disabled, relevant button spinner + `Sending…`.
8. **Reject flow:** tapping `Reject…` does not submit; 200ms height animation expands inline optional textarea (max 3 lines, placeholder **“Tell the agent why, or what to do instead (optional)”**) and swaps triad for:
   - `Send rejection` primary/tonal attention fill (attentionFill with onAttentionFill) or attention-surface button (no red), key `permission-reject-send`; submits `{decision:"reject", message:<trimmed or omitted>}`. Empty message valid.
   - `Back` text/outline returns to triad, preserves typed text if reopened within sheet session.
   - On server reject error, show inline notice above action bar; stay in flow.
9. **Always allow confirmation dialog:** modal dialog radius 24, title **“Always allow `<patterns or resources>`?”**, body **“OpenCode will remember this choice for this project. You can remove saved grants from the server later.”**, actions `Cancel` (text) and `Always allow` (primary/attention? use primary accent; this is not destructive) → reply `{decision:"always"}`. If `save[]` non-empty show patterns mono list; else resources mono list. On success close both and toast **“Always allowed”**.
10. Reply API live: `POST /api/session/{sessionId}/permission/{requestId}/reply` body `{"decision":"once"|"always"|"reject","message"?: string}`. **Live 2.1.1 uses `decision`, not the older beta `reply` field.** 204 no body. Error handling: 404/409 → toast **“Already handled elsewhere.”**, close sheet + refresh; 401 banner; network → inline error + retry; validation errors show details.
11. Auto-present behavior: when `permission.asked` arrives for open foreground session and no sheet open, open this sheet after 150ms; if audio/notification preferences enabled, show in-app attention toast **“Needs your decision”** (no OS notification). If sheet already showing another request, queue and show count `1 of N`? Simpler: sheet shows current request; after answering, if more pending, next opens automatically with small header `2 of 3`. Include count when queue >1.

**States:** idle; submitting once/always/reject; reject message expanded; always confirm; error inline; stale/409 handled; queued multiple requests; offline (actions disabled with banner); loading hydration skeleton if opened from Requests before item loaded.

### 7.4 C4 FormRenderer

Shared renderer used by transcript inline form card, Requests hub sheet, and mobile-style full-screen dialog. Source API `Form.Info {id, sessionID, title, metadata?, fields[]}`; field union: `string`, `number`, `integer`, `boolean`, `multiselect`, `external`. Live 2.1.1 form reply endpoint is `POST /api/session/{sessionID}/form/{formID}/reply` body `{answer:{...}}`; cancel is `POST /api/session/{sessionID}/form/{formID}/cancel` (verify/use 404 fallback? target live uses documented); state read `GET .../form/{formID}/state` not needed for pending flow. Live pending forms listed by `GET /api/form` (not `/api/form/request`).

**Presentation:**
- ≤4 declared fields and no description >140 chars → modal bottom sheet (max-width 560, max-height 88vh, radius 30 top).
- ≥5 declared fields OR any field description >140 chars → full-screen dialog (within app window, surface ground; top bar with close/back + title; pinned footer).
- Header: icon `listChecks` tile + title `form.title` (Title 22 or Headline based presentation) + Secondary origin line: `sessionID === "global"` → **“Asked by an MCP server”**, else **“Asked by the agent in this session”** (+ session title if available).
- Fields scroll vertically, gap 16; each field wrapper key `form-field-<key>`:
  - Common label: field.title ?? humanized key, Label 13/18 text1; required asterisk **`*`** in accent/attention; description Secondary text2 below/above control; helper/error line below.
  - `string` without options: text field radius 14, height 48 (multiline TextArea if maxLength absent or >120; min 1 max 5 lines); `format` sets input type (`email`, `url`, `date`, `datetime-local`); `placeholder`, `default` prefill; character counter `x/maxLength` when maxLength set; inline validation for required/minLength/maxLength/pattern/format.
  - `string` with `options`: if ≤4 options → radio card group in rounded surface1 container, each option row min 48 with title + optional description; if ≥5 → styled native `<select>`/custom dropdown full-width height 48, options with descriptions shown below selection or in menu (native select can't show description in menu; use custom listbox/popover). `custom:true` adds `Other…` option revealing text field (200ms reveal).
  - `number`/`integer`: input type number/text inputmode decimal/numeric (integer digits-only pattern); min/max validation inline copy **“Must be between `<min>` and `<max>`.”** (or just min/max), no steppers.
  - `boolean`: Switch row card (surface1, radius 14, padding 12) title + description, toggle 48 hit.
  - `multiselect`: options; ≤8 options → wrap of pill/chip toggle buttons (surface2, selected accent tint/border; height 36? chips 32 min target 48 via padding); ≥9 → checklist of checkbox rows in surface1 rounded container; enforce minItems/maxItems with caption **“Pick `<min>`–`<max>`”** or **“Pick at least N”**; `custom:true` adds `Add your own` input + add button creating chip options with selected state.
  - `external`: action card surface1 radius 14 padding 12 with title, description, trailing externalLink icon, caption **“Opens in your browser”**; opens URL externally; contributes no answer key; never blocks validation.
- **`when` conditional:** `when` is array of `{key, op:"eq"|"neq", value}`; active only if ALL conditions hold against current answers; `eq` on multiselect means includes; unanswered reference → condition false. Inactive fields hidden with 200ms expand/collapse (instant reduced motion), excluded from validation and reply payload; draft answers retained in state when reactivated. Evaluate live on every change.
- **Validation on submit:** button always enabled (optimistic; disabled only while submitting); validate all active fields per schema; show inline errors under first/all offending fields + scroll/focus first error; do not call server if invalid. Server 400 `FormInvalidAnswerError` → attention banner pinned above footer **“The server rejected these answers. Check the highlighted fields.”** + server message in Details; keep form open. 409 already settled → toast **“Already answered elsewhere.”** and close/refresh.
- **Footer pinned bar:**
  - Primary full-width `Send answers` (52px, spinner while posting).
  - Secondary text button `Dismiss` → confirm dialog **“Dismiss this request?”** body **“The agent continues without your answers.”** actions Cancel / Dismiss (attention) → `POST .../cancel` 204; on success close + mark card dismissed; errors inline/toast.
- **Inline transcript card (`FormRequestCard`):** min-height 72, surface2 radius 22, `listChecks` icon tile, title, Secondary `N questions`, trailing tonal button `Answer` opens renderer; card persists in transcript (from message or local event) and flips to quiet state `Answered` with success check / `Dismissed` when `form.replied`/`form.cancelled`; never disappears. Auto-open renderer when `form.created` for foreground open session and no other sheet is open; only once per form id.
- Keyboard: Enter in single-line text doesn't submit form unless explicit button; Escape closes sheet (not if submitting? allow close with confirmation if dirty? Spec: Escape closes sheet via same dismiss confirm only if any answers entered; otherwise closes directly). Focus trap + restore.

**States:** rendering; dirty; validation errors; submitting; server-invalid; settled elsewhere; cancel confirmation; external link failure toast; offline disabled footer with banner.

### 7.5 C5 Changes / Review (`/session/:sessionId/changes`)

**Purpose:** inspect files changed by the conversation, review lines, leave feedback for the agent.

**Data:**
- `GET /api/session/:sessionId/diff` (live returns `{location?, data: FileDiff.Info[]}` — verify response envelope; handle array or `{data}`). `FileDiff.Info: {file, patch, additions, deletions, status:"added"|"deleted"|"modified"}`. Also fetch session `GET /api/session/:id` for title/project; optional `GET /api/vcs/diff?mode=working&location[directory]=...` is **not** part of this screen (deferred; only conversation diff).
- Parse unified patches client-side: split by `diff --git`/`---`/`+++` file headers, hunks `@@ -a,b +c,d @@`, lines `+`/`-`/` `/`\`; build `FileDiffModel` {file, status, additions, deletions, hunks[{oldStart,newStart, lines[{kind,oldNo?,newNo?,text}]}]}. If `patch` empty or unparseable, show raw mono patch block with stats; binary/no hunks → “No textual diff”.
- Refresh button re-fetches; changes may update while agent runs (poll? spec: manual refresh + refetch on mount and when session execution succeeds SSE while screen open; show non-intrusive “Changes updated” if data changed while comments exist).

**Layout:**
- Top bar: back arrow → `/session/:sessionId`; title **“Changes”**; trailing `Refresh` icon; Secondary subtitle under bar or top metadata row: session title + project basename.
- Summary bar: `N files · +A −D` (success for +, text2 for −), `M of N viewed` Secondary, toggle **“Guided”** switch (label + switch; default **on** for first visit, persisted per session? Spec: default on; state persisted locally per session).
  - **Guided mode ON:** show review in guided order: file list grouped by status/intent-agnostic sections (`Added`, `Modified`, `Deleted`; if repository patch metadata lacks intent, do **not fabricate “intent” labels** — use neutral **“Changed files”** grouping; live FileDiff.Info has no intent field; flagged open question). Each file is a card with header (status letter A/M/D, file path, +/−, viewed check, comment count), compact hunk preview up to 3 lines per hunk with `Show full diff` button, and inline comment add affordance; all files rendered in scroll with card radius 18, padding 12, gap 12. Clicking file header expands/collapses full diff inline (respect reduced motion).
  - **Guided mode OFF:** two-pane layout when window ≥1000px: left **file sidebar** width 260px (surface1, hairline right, scrollable) listing files with status letter, path (ellipsis, title tooltip), +/− counts, viewed check, comment count; selected file accent-tinted. Right: full diff viewer for selected file. Window <1000px: file sidebar becomes a top `Files (N)` button opening a file-picker sheet; diff viewer full width.
- **File header** above diff: file status badge A/M/D (radius 9, 36px? use small pill), file path mono 13/19 ellipsis + copy path button, `+A −D`, toggle `Viewed` button (check; persists key `viewed:<sessionId>:<file>` in localStorage; updates `M of N viewed`), `Ask about file` text button. If file status deleted show appropriate styling (removed lines text2).
- **Diff toolbar:** `Unified` / `Split` segmented toggle (2 buttons with icons; default Unified; persist locally per session), hunk navigation `prev`/`next` arrow buttons with `Hunk 1 of N` label (scrolls to hunk; disabled at ends), `Copy patch` button copies raw file patch (toast/check for 2s), `Comment` button opens comment composer for current file/selected line if any. In Split view: two columns old/new with aligned rows (deletions left, additions right, context both), line numbers both sides, horizontal scroll if needed; in Unified: single column line numbers old/new, plus/minus gutter, lines.
- **Diff colors/typography:** Mono 13/19; added lines text1 on success tinted background (success @ ~12–14% computed via color-mix with transparent; use `color-mix(in srgb, var(--success) 12%, transparent)`), plus `+` gutter in success; removed lines text2 on neutral surface3/attention-neutral? No red: removed background subtle `surface3`/text2 with `−` gutter in attention/text2; context text2; hunk header surface2/inset text3 with `@@` mono, radius 9, sticky within file card? keep simple non-sticky. File header hairline. Empty diff state no lines.
- **Comments (local review comments sent as a prompt):**
  - Clicking a diff line selects it (accent hairline highlight); `Add comment` opens compact inline composer under that line (or bottom sheet on compact): textarea placeholder **“What should change here? (optional)”** + buttons `Cancel` / `Add comment`; comment can be file-level via file header `Comment` (line null) or line-level (store file, hunk/line numbers, side, line text excerpt). Empty comment text still allowed? Require non-empty text or allow note? Spec: require non-empty trimmed text (button disabled until text).
  - Comments list/count per file and total shown in summary (`N comments`). Each comment card in file header/list with quote context (mono 1 line ellipsis), text, `Resolve`/check? Native goldens mention draft/pending/resolved. Spec: comment has state `draft` (default) → after sending to agent mark `sent`; user can delete pending comment; `Resolve` toggle marks locally resolved so it is excluded from Send count; persist per session in localStorage. Keep scope: comments supported states draft / sent / resolved; pending comments count drives footer button.
  - Pinned bottom action bar: when there are unsent draft comments: `Done` (text/secondary, returns to conversation) and primary `Send N comments` (`N` = active draft comments). Sending composes a single prompt:
    ```
    Review comments on the changes:
    <file>:<line> — <comment text>
    (include excerpt line context as quoted line)
    ```
    then `POST /api/session/:sessionId/prompt` with `delivery:"steer"` (or queue? default steer; if idle same), clear/mark comments sent, navigate `/session/:sessionId`; if prompt fails, keep screen, restore drafts unsent, show notice **“Couldn’t send comments.”** + Retry.
  - `Ask about file`: navigate back to `/session/:sessionId` with composer draft prefilled `About <file>: ` (if composer had draft, append newline) and focus; comments remain.
  - Comments are not sent to any server review API (none exists); they are delivered to the agent as a normal prompt. State this in open questions? It's implementation definition.
- **States:** loading (summary + file skeleton cards); empty `No changes yet` body **“Changes made in this conversation will appear here.”** + `Back to conversation` + Refresh; error loading diff (notice **“Couldn’t load changes.”** + Retry + Details); no VCS/unsupported 404/409 → honest empty/error **“Changes aren’t available for this conversation.”** + Details + Back; parsing fallback raw patch; refresh loading subtle spinner; stale/offline banner with cached diff read-only (comments can still be drafted locally? allow drafting, sending disabled); 401 banner; sending comments busy; send error notice; viewed toggle; split/unified; add/edit/delete comment; hunk nav; copy patch copied feedback.


---

## 8. Group D — settings, model picker, voice

### 8.1 D1 Settings hub (`/settings`)

**Layout (max 760):**
- Top bar: back arrow (history back or `/home`), title **“Settings”** (LargeTitle inside scroll header per native hub? Spec: top bar Title 22 and hub heading uses Title 22 in bar; list starts with search pill). Native golden shows “Settings” heading and search pill; render title as LargeTitle 28/34 at top content when no separate top bar title? Pick one consistent: top bar with back arrow only + LargeTitle “Settings” below; but other screens use top bar title. To match reference hub (`hub-dark-en.png` has "Settings" at top with maybe no back arrow?), native pushed page has back arrow then large “Settings”. Spec: top bar back arrow + no title, content heading **“Settings”** LargeTitle 28/34, then search field pill. Settings subpages use top bar back + Title 22 label.
- Search settings pill: height 48, radius 14/pill, surface2, leading search icon, placeholder **“Search settings”**; filters hub rows/entries live; results list replaces grouped hub; no results Secondary text **“No settings match ‘<query>’.”** Searching/navigating updates as user types; clicking result opens page. Clear button.
- Hub rows grouped in surface1 rounded 24 card or individual rows with 12px vertical gap; each row min-height 64, icon tile 36–44 (28px? use icon tile 28 radius 9 or mark 44; native rows likely 28 icon tile + chevron; use shared `ListRow` with 28px icon tile and 48 hit), RowTitle + Secondary subtitle, trailing chevronRight:
  1. **Server** — subtitle `<active profile name> · Connected` / `Offline` / `Not checked`; icon `server`; → `/servers`.
  2. **Agent** — subtitle selected default agent label (`Build` / `Server default`); icon `bot`; → `/settings/agent`.
  3. **Conversations** — subtitle default model label or `Server default`; icon `messageSquare`; → `/settings/conversations`.
  4. **This app** — subtitle **“Appearance, notifications, voice”**; icon `sliders`/`laptop`; → `/settings/app`.
  5. **Help** — subtitle **“About and diagnostics”**; icon `help`; → `/settings/about`.
- Footer Secondary caption: app name + version `OpenCode Desktop <version>` (centered, text3). Do not display password/URL credentials.
- States: normal/searching/no matches; no loading (static local rows + profile status); offline status shown in Server subtitle.

### 8.2 D2 Default agent (`/settings/agent`)

- Top bar back → `/settings`, title **“Agent”**.
- Section label `Default for new conversations` (Label text2). Description Secondary: **“New conversations start with this agent. You can still change the agent for any conversation from the model picker.”**
- Options loaded from `GET /api/agent` (location optional): visible agents (filter out internal/hidden: `compaction`, `title`, `summary` or any `hidden === true`); rows with check mark, title display name (`build`→**Build**, `plan`→**Plan**, `general`→**General**, `explore`→**Explore**, else agent.id/name), supporting = server description or built-in text: Build **“Works on your code and runs tools.”**, Plan **“Plans before making changes.”**; plus first option **“Server default”** (subtitle **“Use whatever the server recommends.”**, selected when no local default).
- Selecting saves to local settings immediately; toast optional none; check updates. Hook shows spinner while saving local only (instant).
- States: loading (skeleton rows), error (notice **“Couldn’t load agents.”** + Retry; keep Server default option selectable), empty (only Server default + note), offline (stale cached list dimmed, cannot change? local selection can change but server verification unavailable; allow selecting Server default and cached agent; show offline banner). Invalid stored agent no longer in list → display Server default selected + subtle note? Spec: treat as Server default and clear stored value on next list load.

### 8.3 D3 Conversation defaults (`/settings/conversations`)

- Top bar back → `/settings`, title **“Conversations”**.
- Rows (shared `ListRow`):
  - **Default model** — subtitle = saved default model label + variant or **“Server default”**; opens ModelPicker overlay in **default mode**; on Apply saves default.
  - **Default agent** — subtitle = chosen agent or **Server default**; → `/settings/agent`.
  - **Show reasoning while running** — switch row, default **on**; persisted local display preference consumed by B: when off, streaming reasoning preview collapses to `Thinking…` row instead of showing live reasoning text (completed reasoning still expandable on tap? Spec: off hides live reasoning text and auto-collapses completed reasoning; user can still open). Label supporting: **“Show the agent’s thinking as it streams.”**
  - **Send with Enter** — switch row, default **on**; when off, Enter inserts newline and `Ctrl/Cmd+Enter` sends. Supporting: **“Press Enter to send. Shift+Enter adds a new line.”** If off supporting **“Press Ctrl/⌘+Enter to send.”**
  - **Reduce motion** — duplicate/shortcut? Keep motion setting under Appearance → Text & motion only; don’t duplicate.
- Rows persist immediately in settings store; no server mutation.

### 8.4 D4 This app (`/settings/app`)

- Top bar back → `/settings`, title **“This app”**.
- Rows:
  - **Appearance** — subtitle **“Colours, mode, text & motion”**; icon palette → `/settings/appearance`.
  - **Notifications** — subtitle **“Finished work, questions, quiet hours”**; icon bell → `/settings/notifications`.
  - **Voice typing** — subtitle **“Speech models and language”**; icon mic → `/settings/voice`.
  - **About** — subtitle **“Version, diagnostics, licences”**; icon info → `/settings/about`.
- Static, no loading.

### 8.5 D5 Appearance (`/settings/appearance`)

**Layout (max 760):**
- Top bar back → `/settings/app`, title **“Appearance”**.
- **Preview card** at top: surface2 radius 22 padding 16, mini conversation mock rendered with live tokens: agent mark + “OpenCode” label, a short assistant line (“Changes are ready to review.”), user bubble line right-aligned (“Run the tests”), pill/chips; updates instantly on mode/theme/text-size/motion change. Label above `Preview` (Label text2).
- **Tabs** (pill/segmented row, horizontally scrollable at narrow): `Colours`, `Style`, `Background`, `Text & motion`. Selected tab accent underline/tint, 48px hit; default `Colours`; persisted in local UI state.
- **Colours tab:**
  - Section label `Mode`; segmented control 3 equal options `Auto` / `Light` / `Dark` (height 40, surface1, selected surface2/accent border or accent fill); default Auto; description Secondary **“Auto follows this computer’s appearance.”**
  - Section label `Theme`; grid of the eight main theme cards (2 columns on ≥600px, 1 column below): **Graphite**, **Nord**, **Catppuccin**, **Dracula**, **Tokyo Night**, **Gruvbox**, **Rose Pine**, **Solarized**. Each card is surface2 radius 18 padding 12 with a live 56px swatch preview (representative ground/accent/partner/text bars using that pack’s current light/dark tokens via `data-theme-preview` / `data-mode-preview`), name Label and selected check. **Graphite** is selected by default; every card is selectable and applies its pack immediately through `data-theme`, persisted locally.
  - Text action `See all 31 themes` opens a bottom sheet listing all 31 packs from the reference list (**Graphite, Catppuccin, Gruvbox, Solarized, Dracula, Nord, Tokyo Night, One Dark, Monokai, Rose Pine, Everforest, Kanagawa, Ayu, Night Owl, GitHub, Palenight, Synthwave, Cobalt, Midnight, Paper, Forest, Ocean, Sunset, Sakura, Lavender, Mint, Coffee, Slate, Amber, High Contrast, Dynamic**). Each row shows a three-dot live swatch, name and selected check; all rows are enabled, selecting one applies and persists it immediately and closes the sheet. Explanatory text: **“Choose from 31 theme packs. Each includes dark and light palettes and applies immediately.”** Footer Close.
- **Style tab:**
  - Section label `Style`; option card **Solid** selected (subtitle **“Flat surfaces, clear hairlines, calm Graphite.”**); remaining native style schools (Glass, Paper, Brutal, Signal, Soft) shown as disabled cards/list with **“Not in this build”** using neutral tokens only. No glass blur applied.
- **Background tab:**
  - Option card **Plain** selected (subtitle **“Use the theme ground colour.”**); **Custom background** disabled with **“Not in this build”**. No image upload mock.
- **Text & motion tab:**
  - Section label `Text size`; segmented `Default` / `Large`; applied via root font scale 1.0 / 1.15 immediately, preview updates; persisted.
  - Section label `Motion`; switch row **Reduce motion** supporting **“Turn off animations and moving indicators in the app.”**; default off (Auto respects OS setting regardless); when on, root attribute disables all animation/transition durations and smooth scroll, spinner becomes static; persisted.
- All settings apply immediately and persist locally; no Save button. Theme mode transition 150ms except reduced motion. Changing mode/theme updates document `data-theme`/`data-mode` and meta color-scheme; open terminal sessions also update their xterm theme/font/options without reconnecting.
- States: default; all theme cards/rows selectable; theme sheet open/closed; Style and Background deferred rows remain disabled (`aria-disabled`) with **“Not in this build”**; no network/loading/error. Offline irrelevant.

### 8.6 D6 Notifications (`/settings/notifications`)

**Honest scope:** This page reproduces the native preference layout and persists local preferences; it controls **in-app** attention feedback only. OS-level notifications / background monitoring are not wired in this build and must be stated clearly, not faked.

**Layout (max 760):**
- Top bar back → `/settings/app`, title **“Notifications”**.
- Top banner/illustration card: attentionSurface/attentionLine, radius 18, padding 16; bell icon mark; title **“Stay in the loop”** (Headline); Secondary **“OpenCode Desktop can alert you inside the app when work finishes or the agent needs an answer. System notifications aren’t available in this desktop build yet.”**
- Section `Notify me about` (surface1 rounded 24 or grouped rows, each min 64 with title/supporting + switch at end, 48px hit):
  - **Finished work** — supporting **“When a reply or run completes.”**; default ON.
  - **Questions for you** — supporting **“When the agent asks a question or needs approval.”**; default ON.
  - **Check in on long work** — supporting **“A reminder when a run is still working after a while.”**; default ON.
  - **Quiet hours** — supporting **“Pause in-app alerts during the hours below.”**; default OFF.
- When Quiet hours ON, reveal 200ms animated section with two time fields (`<input type="time">` styled radius 14 height 48 surface1): `From` default **22:00**, `To` default **07:00**; helper Secondary **“Alerts resume after the end time. Overnight ranges wrap past midnight.”** Validation: allow start==end? Treat as 24h quiet or show inline error **“Choose a different end time.”** Spec: if equal, show inline error and don’t use quiet window until corrected. Persist on change.
- Below: text action **“Send test notification”** (Label accent) → after 150ms shows an **in-app** notification banner/toast at top of app (shared `InAppAlert` component, attentionSurface card, title **“Test notification”**, body **“In-app alerts are working.”**, dismiss X) and if quiet hours currently active & Quiet hours enabled, instead show Secondary toast **“Quiet hours are on — alerts are paused until <time>.”** This is explicitly in-app, not OS.
- Behavior in app: attention toast/banner for permission/form arrivals shows only if Questions for you ON and not quiet hours; on execution success for a session not currently open/foreground session? show in-app toast **“Finished work”** + session title if Finished work ON and not quiet hours (only when document visible/active? In-app visible alerts only when window focused; when hidden, no fake OS notification). Check-in long work: while a session runs >8 minutes (escalate after 8000ms is for permissions; check-in timer spec 5 min? Use 8 minutes? Avoid invented; define check-in after 5 minutes of continuous running) show one in-app banner per run if enabled and not quiet hours, wording **“Still working”** + session title. This is local behavior, documented.
- States: default; quiet hours on/off; validation error equal times; test alert visible; toggles persist immediately. No loading/network errors.

### 8.7 D7 Voice typing (`/settings/voice`)

**Honest scope:** Voice capture/transcription is **not implemented** on desktop; this screen reproduces the settings layout with the capability honestly marked unavailable. No fake models, no fake microphone transcription, no mocked download.

**Layout (max 760):**
- Top bar back → `/settings/app`, title **“Voice typing”**.
- Top attention/info Notice card: mic icon + title **“Voice typing isn’t available on this computer yet”**; body **“The mobile app uses on-device speech models. This desktop build has no speech engine wired, so the microphone can’t transcribe your voice yet.”**
- Section `Speech model` (native model cards rendered disabled):
  - Choice cards (surface1 radius 18, disabled 0.38, radio unselected disabled): **Balanced** (supporting **“A balance of speed and accuracy.”**), **High accuracy** (supporting **“Slower, more accurate transcription.”**), **Compact fallback** (supporting **“Smallest option for slower computers.”**). No sizes/percentages invented.
  - Row text: **“Models aren’t installed”** / `Downloading isn’t available in this build.` (Secondary). No functional download button; if shown, disabled with accessible reason.
- Section `Language`:
  - Segmented control disabled: `Auto detect` (selected), `English`, `Arabic`, `Same as the app`? Native summary: transcription language chips Auto detect, English, Arabic, Same as the app. Render four disabled chips/segments; selected Auto detect.
  - Row **“More languages”** with chevron disabled, Secondary **“Not available in this build”**; no sheet of fake languages (or opens disabled notice sheet listing only existing options? Keep disabled).
- Section `When you stop talking`:
  - Switch row **“Stop when I stop talking”** disabled OFF; supporting **“The mobile app stops recording after a short pause.”**
  - Pause length segmented `Short` / `Medium` / `Long` disabled with Medium selected visually.
- Section `Read aloud` (optional parity): not included; omit to avoid non-working controls? Spec: do not include; listed deferred/open in §15.
- Bottom Secondary caption: **“Voice settings will become available when a desktop speech engine is added.”**
- States: static disabled controls with `aria-disabled`; no fake loading/error. Offline irrelevant. Composer mic button opens a notice sheet linking here; no microphone permission prompt occurs.

### 8.8 D8 Model picker overlay (session mode / default mode)

**Data:**
- Open: load in parallel if not cached/fresh: `GET /api/model` (live 2.1.1 returns `{location, data: Model.Info[]}`; tolerate raw array or `{data}`) and `GET /api/agent` (tolerate `{data}`) and `GET /api/model/default` (returns `{location, data: Model.Info}` for default; for new sessions display default; errors non-blocking). Location query optional (omit → server default location; acceptable; if active session has location, pass `location[directory]` encoded for models/agents to match project).
- Model.Info live fields: `id`, `modelID`, `providerID`, `name`, `variants: [{id, settings?}]` (variant labels from `variant.id`; tolerate strings), `capabilities`, `cost`, `status`, `enabled`, `limit`. Visible list: models with `enabled !== false` and `status !== "disabled"`; keep all providers in `GET /api/provider` not required; group by `providerID` and provider display name (fallback providerID; provider list if fetched can supply name). `modelKey = providerID + "/" + id` (id/modelID may equal; use `id` for API ref? Live session model examples `{id:"deepseek-v4.1-flash-free", providerID:"opencode", variant:"max"}` and model has both id & modelID equal; use `model.id` as ref `id`).
- Agents visible filter as §8.2; display names/descriptions mapping same.

**Presentation:** modal bottom sheet within column, max-width 560, top radius 30, max-height 88vh; scrim; focus trap. In **wide**, still bottom-anchored sheet per desktop decision.
- Header: drag handle; title **“Choose a model”** (session/default); for Switch model title **“Switch model”**; close X button. Subtitle line optionally shows target (`This conversation` / `New conversations`).
- Pinned header area below title: **Thinking** row when selected draft model has variants: label `Thinking` (Label text2) and wrap/scroll row of chips: `Default` (empty variant) + each variant label mapped (`minimal`→Minimal, `low`→Low, `medium`→Medium, `high`→High, `xhigh`→Extra high, `max`→Max; unknown capitalize). Selected chip accent. Tapping updates draft variant only; no network until Apply. If selected model has no variants, hide row.
- Search field: placeholder **“Search models”** with search icon, height 48, radius 14, surface1; filters by model name, providerID/providerName, model id, case-insensitive; preserves selection.
- Scrollable body:
  - Loading with no cached choices: skeleton list rows 56×4 + Secondary **“Loading models…”** (or Notice progress); disable Apply.
  - Error with no choices: attention Notice **“Couldn’t load models.”** + `Retry`; no stale fake list. Error with existing choices: show cached list dimmed? Show inline Notice top **“Couldn’t refresh models. Showing the last list.”** + Retry.
  - Empty: Notice info **“No models are available from this server.”** + `Retry`.
  - Models list grouped by provider with Section labels (provider name); each row min-height 56: selected mark/radio check (accent) or blank placeholder, title = model.name (RowTitle), supporting Secondary = provider display name + optional status/limit? Keep provider name and `Free` only if verified cost all zero? Don't label free unless `cost` entries all input/output 0; optional small `Free` chip when cost array length>0 and all zero. Tap selects draft model (resets/keeps variant: if same model keep variant; if new model choose `""` default first or keep matching variant if exists? Spec: when switching model, default variant to `""` (Default) if available; if model only has variants and no empty, keep none/default). No network until Apply.
  - **Server default** option (only in **default mode** and if `offersServerDefault`; for session mode, no Server default row because session already has a model/server default resolved): row at top with server default model name from `/api/model/default` (e.g. `Big Pickle`) or text **“Server default”**; selected check; selecting sets draft `null`.
  - Divider/section **Agent** (Label) when agents loaded: rows with check mark, display name, supporting description; tapping sets draft agent. If agents error show compact Notice + Retry without breaking model list.
- **Pinned apply bar** (sheet footer, surface2 top hairline, padding 12–16):
  - In session mode: Secondary caption **“Applies to this conversation’s next turns.”** (if session busy add **“Changes apply from the next step.”**? Keep caption native “Applies to this session’s next turns.” per design doc) + primary 52px `Use for this session`.
  - In default mode: caption **“Applies to new conversations.”** + primary `Use for new sessions`.
  - Disabled if no choice made/loading/empty; if nothing changed vs current, button still closes (label `Use for this session` enabled or `Close`? Spec: enabled when selection valid; if unchanged, just close). Show spinner while applying.
- **Apply behavior (session mode):**
  - If model/variant changed: `POST /api/session/:id/model {model:{id,providerID,variant?}}` (omit variant if empty; include variant string if non-empty). If agent changed: `POST /api/session/:id/agent {agent}`. Run sequentially (model then agent); if first succeeds and second fails, show notice **“Model changed, but the agent couldn’t be switched.”** and keep sheet open with updated current state; update store from responses/events. On both success close sheet + toast optional `Model updated`? No toast necessary; update composer chip. On error show attention Notice **“Couldn’t change the model.”** + Details with retry; keep draft selection for retry.
  - If no changes, close.
  - While session is running, allowed; server applies next turns/steps. Disable Apply while posting; keep sheet dismissible unless applying? Allow dismiss; stale apply ignored if sheet closed.
- **Apply behavior (default mode):** validate model still in list (unless Server default); save `{model?: {id,providerID,variant?}, agent?: string|null, serverDefaultLabel}` to settings store; close; update Settings Conversations row/default and composer model chip on `/new`. No server call. If stored model no longer in server list, show as unavailable in picker with Secondary `Unavailable on this server` and don't apply unless reselected or Server default.
- **Events:** `session.model.selected` / `session.agent.selected` update current session state live; if sheet open and no unsaved draft changes, reflect new current; if user has draft changes, keep draft and show subtle note? Spec: keep draft; apply will overwrite server current as user intent.
- **States summary:** loading; loaded; empty; error no cache; error with cache; search no matches (`No models match “<query>”.` + Clear search); agents loading/error/empty; thinking row shown/hidden; applying; partial apply error; offline (cached list shown, Apply disabled with notice **“Connect to the server to change models.”**; in default mode local default can still change? Allow local change offline since it's local setting, but model list cache required; if no cache show error. Simpler: allow default mode local save from cached list; session mode needs server so disable Apply); 401 banner.

### 8.9 D9 Switch model overlay

- Opened from B failed reply notice `Switch model`; title **“Switch model”**; same picker content as session mode, but:
  - Current model row and models already used/failed in this session? We have current model; disable current model option with caption **“Current model”**; keep others enabled.
  - Suggested/free labels: if we cannot determine plan/usage, show `Free` only when model cost is zero as verified; no “Suggested” unless current model missing from list or first enabled model; spec: no suggested section (not enough verified data) — list normally.
  - Primary button **“Use model and try again”**; on click applies model POST, closes sheet, and invokes B retry hook to resend the failed turn’s user prompt via `POST /api/session/:id/prompt`; if retry fails show toast/inline in chat; if model POST fails keep sheet open with notice.
  - Context-limit guard: if model.limit.context exists and current session tokens total (`input + output + cache.read + cache.write`? Use `tokens.input + tokens.output + tokens.cache.read + tokens.cache.write` estimate vs `limit.context`) exceeds limit, show row disabled with Secondary **“Conversation too long for this model”**. This is a best-effort estimate; document open question about exact native rule. Maybe skip to avoid false blocking? Include limit check as described but it's approximate; mark spec-defined.
- Loading/error/empty same as D8.


### 8.10 Terminal screen (`/terminal`, desktop extension)

**Purpose:** A real browser terminal backed by the active server's PTY API, modelled on the mobile app's terminal capability. **Never fake command execution locally**; every shell, input byte, output frame, resize and close goes through the configured server.

**Entry and layout (max-width review / 1180):**
- Home header includes a terminal icon button (`home-terminal`, aria-label `Terminal`) navigating to `/terminal`; protected route redirects to `/welcome` without a profile like other server routes.
- Top bar back → previous (or `/home` fallback), title **“Terminal”**, trailing Refresh icon button (`terminal-refresh`) and tonal **“New terminal”** button (`terminal-new`).
- Loading state: skeleton rows with accessible status **“Loading terminals…”**.
- Empty state: icon, title **“No terminals yet”**, body naming the active profile, and **“New terminal”** action (`terminal-empty-new`).
- Loaded list: tab strip (`role="tablist"`, aria-label `Open terminals`) with one tab per PTY (`terminal-tab-<id>`) showing a running/exited status dot and title. Selecting a tab swaps the active session. First running PTY is selected by default; otherwise the first PTY. Toolbar shows title, cwd, status chip (`terminal-status`, e.g. `Running`, `Exited · 0`) and **Close** button (`terminal-close`).
- Terminal frame hosts xterm.js (`@xterm/xterm` + `@xterm/addon-fit`) with the active session mounted; scrollback 5000, fitted to the frame on mount/resize (debounced REST resize).
- Close opens a confirmation dialog (`terminal-close-dialog`) explaining that this ends the shell process and removes retained output; actions **Cancel** and **Close terminal** (`terminal-close-confirm`). Delete errors stay in the dialog (`terminal-close-error`); a 404 is treated as already gone.
- Offline/unavailable state (`terminal-offline`): offline Notice with Retry calling connection retry; 401 with **Update password** routing to `/servers/:id?focus=password`; other disconnected states explain terminal unavailability while connecting, with no fake terminal.
- Load error (`terminal-load-error`) and create error (`terminal-action-error`) use attention Notices with retry/details; a refresh error with an existing list shows stale-list notice (`terminal-refresh-error`).

**Connection lifecycle (`TerminalSession`, one lifecycle per PTY id):**
1. On mount for a running PTY, request a connect ticket with `POST /api/pty/{id}/connect-token` (`x-opencode-ticket: 1` header) and open a WebSocket to `ws(s)://<server>/api/pty/{id}/connect?ticket=<ticket>&cursor=<cursor>` with `binaryType = "arraybuffer"`. Ticket is single-use and short-lived; never put Basic credentials in a URL.
2. Parse frames: binary starting with `0x00` is JSON metadata `{cursor}` setting the absolute byte cursor; text frames and other binary frames are terminal output. Write output to xterm and advance the cursor by output UTF-8 byte length when it is known; keep `-1` until the first meta frame. Send xterm input as text frames only while the socket is open.
3. Initial connecting shows an overlay (`terminal-connecting`); live removes it. On unexpected close, check `GET /api/pty/{id}`: exited → keep output in place and show read-only exited banner (`terminal-exited-banner`); 404 → remove tab via parent; unauthorized → error. Otherwise auto-reconnect up to **3** attempts with backoff 600 / 1500 / 3000 ms, resuming from the latest absolute cursor and showing `terminal-reconnecting`.
4. Exhausted reconnect, unauthorized or non-retryable errors show `terminal-error` with error message/details and **Retry** (`terminal-retry`), which resets attempts, closes any stale socket, requests a new ticket and reconnects from the latest cursor. Reconnecting to a PTY that exited closes with 4404/“session exited” and becomes exited read-only.
5. A PTY already exited when opened shows `terminal-exited-state` (**“Terminal exited”**) with no WebSocket connection or ticket request.
6. Resize: fit on mount, window resize, host `ResizeObserver`, xterm resize and after appearance changes; debounce 120 ms and call `PUT /api/pty/{id}` with `{size:{rows,cols}}` only when changed. Resize failures are ignored when the terminal is exited/removed.
7. Appearance: read semantic terminal tokens from `tokens.css` through a hidden probe and normalize to `rgba()` values for xterm; update xterm theme, mono font family, mono font size (follows text-size setting) and cursor blink (off when Reduce motion) without reconnecting whenever theme, resolved mode (including Auto OS changes), text size, reduce motion or root data attributes change.
8. Keyboard: global Escape focus-blur/jump shortcuts must not steal focus or keys from inputs inside `.xterm`.

**Terminal chrome styling:** all in `terminal.module.css` using semantic tokens only (no raw colours/sizes): bordered frame radius 18 surface/ground, tab strip horizontal overflow, running accent/success dot, exited neutral dot, overlays centered on terminal surface, retry/reconnect banners, honest offline/empty panels.

**States:** loading; empty; loaded running; connecting; live; reconnecting; error + retry; exited read-only (initial and after live exit); refresh error with stale list; create error; offline; unauthorized; close dialog/deleting/delete error. No mocked shell output.

**Limits / honesty:** Shell processes and retained output live on the server and survive route changes, but the app does not persist open-tab selection or terminal scrollback across reloads; reconnect history is bounded by the server's retained PTY output, and a terminal opened after exit cannot replay old output. Closing removes retained output. Terminal support requires a server that exposes the PTY endpoints (verified live on OpenCode 2.1.1) and browser CORS/WebSocket support; no terminal-specific Tauri Rust commands are added, and Tauri packaging/verification remains deferred (§15).

---

## 9. Shared component library and engineering contract

### 9.1 Shared foundation (built by the coordinator before Phase 2)

Project structure:

```
src/
  app/                 # bootstrap, router, providers, shell, global overlays (coordinator)
  shared/
    tokens.css         # 31 theme-pack palettes, derived semantic roles, type/space/radius/motion tokens, base elements
    ui/                # shared primitives (coordinator owns)
      Button.tsx, IconButton.tsx, Field.tsx, TextArea.tsx, Select.tsx, Switch.tsx,
      Segmented.tsx, Chip.tsx, Card.tsx, ListRow.tsx, SectionLabel.tsx, TopBar.tsx,
      Sheet.tsx, Dialog.tsx, Notice.tsx, Skeleton.tsx, Spinner.tsx, ProgressBar.tsx,
      EmptyState.tsx, Toast.tsx, Mark.tsx, Menu.tsx, CopyButton.tsx, Icon.tsx
    api/               # HTTP client, auth, types, probe, pairing parser, SSE, diff parser
    state/             # connection/profile store, settings store, sessions store, session store,
                       # approvals store, model picker store, toast store
    utils/             # time, basename, formatting, cn
  features/
    group-a/           # Welcome, Servers, ServerEditor, Home, AllConversations, NewConversation
    group-b/           # Conversation, Transcript, ToolCard, Composer, Model chip (invokes shared overlay)
    group-c/           # Requests, PermissionCard, PermissionSheet, AlwaysAllowDialog, FormRenderer, Review
    group-d/           # SettingsHub, AgentSettings, ConversationSettings, ThisApp, Appearance,
                       # Notifications, Voice, About, ModelPickerSheet, SwitchModelSheet
    terminal/          # TerminalScreen, TerminalSession, PTY frame/URL protocol, xterm theme bridge,
                       # terminal.module.css
```

- Styling: plain CSS + CSS Modules per feature/component, all values via CSS variables from `shared/tokens.css`. **No inline hex colours, no arbitrary spacing outside the 4/8/12/16/20/24 scale, no new font sizes/radii/shadows.** Layout-only values (max-width, grid split, z-index, 1px hairlines, 48px target) are allowed as named tokens/constants. Add a token-lint script (Node) that fails on hex colours outside `tokens.css`, font-size not in scale, etc.
- No external component/UI CSS framework (no MUI/Tailwind) so tokens stay enforceable. Allowed runtime libraries: `react`, `react-dom`, `react-router-dom`, `react-markdown`, `remark-gfm`, `lucide-react`, `@xterm/xterm` and `@xterm/addon-fit` for the browser terminal, optional lightweight syntax tokenizer; avoid heavy deps. xterm's bundled CSS is the only third-party UI stylesheet; feature CSS remains token-only. State: React context + `useSyncExternalStore` stores; no Redux needed. Tests: `vitest` + `@testing-library/react` for unit/components; headless browser testing if available (or Vite preview + HTTP/SSR checks if not; see §15).
- **Browser runtime:** no Tauri JS/Rust runtime dependency in the app. Local persistence (profiles metadata, active profile, settings, drafts, comments, viewed state) uses `localStorage` via a small storage adapter; the password map uses its tab-scoped `sessionStorage` backend by default and `localStorage` only with opt-in (see §10.1). Do not install or compile Tauri CLI/crates or invoke Rust tooling.
- **Tauri wrapper for later:** include `src-tauri/tauri.conf.json` (devUrl `http://localhost:1420`, frontendDist `../dist`, window title OpenCode Desktop, size 1180×820/min 960×640, CSP allowing `connect-src http://* https://* ws://* wss://*` for HTTP/PTY WebSockets and `ipc:`/`http://ipc.localhost` for future commands if needed) and a README section explaining prerequisites on a real laptop (Rust ≥ Tauri 2 MSRV, WebKitGTK/GTK dev packages on Linux, `npm run build`, `npx tauri build`). Do not create/compile Rust code here; no attempt to run `cargo`/`rustc`.
- Frontend dev server port 1420 (Vite), preview 4173, host 127.0.0.1 only for this phone-local environment (the phone's browser opens `http://127.0.0.1:1420`). The deployed laptop build is static assets served locally; it reaches the OpenCode server over the network using the user-entered profile URL. Vite config uses relative asset paths (`base: './'`) so the build can be wrapped/served later.

### 9.2 Shared UI primitives contract

- `Button`: variants `primary` (accent fill/onAccent), `secondary` (surface2 + hairline + text1), `tonal` (accent/attention surface tint), `ghost`/`tertiary` (transparent + accent/text2), `attention` (attentionSurface + attentionLine + attention text), `attentionFill` (attentionFill + onAttentionFill for rejection/send rejection). Sizes `lg` 52px, `md` 44px, `sm` 40px; radius 14; optional leading/trailing icon; `loading` spinner + disables; `fullWidth`.
- `IconButton`: 48 hit area (visual 40), `aria-label` required; variants ghost/secondary; disabled opacity.
- `Field`/`TextArea`: label (Label), helper Secondary, error Secondary attention, radius 14, height 48/52, surface2/ground inset, focus ring 2px accent; password mode with paste/eye suffix slots; optional counter; supports mono font variant.
- `Switch`: track 44×26? Use native-feeling token: 48px hit row wrapper; switch visual 40×24 pill, selected accent, knob surface2, 150ms transition (instant reduced motion); `role="switch"` `aria-checked`.
- `Segmented`: container radius 14 surface1 padding 4; options height 36/40, selected surface2/accent tint with accent text, gap 4; used for Mode, text size, diff Unified/Split, language; supports disabled.
- `Chip`: height 32, radius pill, padding 0 12, surface2/hairline; variants neutral/accent/attention/success; optional icon; `button` when clickable; wrap container gap 8.
- `ListRow`: min-height 56/64; leading icon/tile, title RowTitle, supporting Secondary (1–2 lines), trailing chevron/switch/check/action; entire row clickable button when onClick; attention/disabled states.
- `TopBar`: sticky top, height ~56–64, back IconButton, title Title 22 or large variant, trailing actions; transparent/ground background with hairline when scrolled? Use ground with bottom hairline when sticky.
- `Sheet`/`Dialog`/`Menu`: portal to app root; scrim colour var; Sheet max-height 88vh, top radius 30, handle 36×5, close button optional, focus trap/restore, Escape closes when dismissible, `aria-modal`, body scroll lock; Dialog radius 24 max-width 420, title Title 22, body Body, actions right/bottom; Menu/popover surface2 radius 14 shadow, items min 48.
- `Notice`: tones info/progress/success/attention; props title?, body/message, action?, secondaryAction?, details? expandable, copyDetails?; attention uses attentionSurface/attentionLine/attention; error never red.
- `EmptyState`, `Skeleton`, `Spinner` (2px stroke accent), `ProgressBar` (4px high, radius 2, accent fill on surface3), `Toast` host, `Mark` (44 radius 12 tinted icon), `Icon` wrapper (lucide, token sizes), `CopyButton` (clipboard API with fallback, copied check 2s + toast).
- All interactive elements keyboard focusable with visible focus ring; labels/icons aria; no color-only status (always icon/text too).

### 9.3 Shared stores/API exposed to feature groups

- `useConnection()`: `{profile, status: 'idle'|'connecting'|'online'|'offline'|'unauthorized', serverInfo?, error?, retryNow(), updateProfile()}`, global SSE lifecycle, reconnect, auth 401 handler. `connection` store owns active profile + credentials and exposes `request()` helper.
- `api` methods (typed): `probeInfo(baseUrl, username, password)`, `listSessions(params)`, `getSession(id)`, `createSession(input)`, `patchSession(id, patch)`, `deleteSession(id)`, `getMessages(id, params)`, `getActiveSessions()`, `sendPrompt(id, body)`, `interrupt(id)`, `getInbox(id)`, `updateInboxItem(id, inboxID, delivery)`, `deleteInboxItem(id, inboxID)`, `setSessionModel(id, model)`, `setSessionAgent(id, agent)`, `listModels(location?)`, `getDefaultModel(location?)`, `listAgents(location?)`, `listProjects()`, `listPermissions()`, `getSessionPermissions(id)`, `replyPermission(sessionID, requestID, decision, message?)`, `listForms()`, `getSessionForms(id)`, `replyForm(sessionID, formID, answer)`, `cancelForm(sessionID, formID)`, `getSessionDiff(id)`, `listSavedPermissions`, PTY methods `listPtys(location?)`, `createPty(input)`, `getPty(id, location?)`, `updatePty(id, patch, location?)`, `deletePty(id, location?)`, `createPtyConnectToken(id, location?)`, etc.
- `useSessionsStore()`: sessions map/list, active set derived from `/api/session/active` + execution events, loading/error/cursors; actions `refresh()`, `loadMore()`, `search()`; consumes global SSE events for rename/delete/created/status/execution.
- `useSessionStore(sessionId)`: session info, messages, in-flight projection, inbox, pending requests/forms, loading/error/offline; actions `sendPrompt`, `queuePrompt`, `interrupt`, `applyModel`, `applyAgent`, `retryLastPrompt`, `rename`, `delete`, `reload`, `loadOlder`. B owns most projection logic in `features/group-b/state/sessionProjection.ts`; shared store holds raw events/actions. **Contract:** parent exposes `useSessionRuntime(sessionId)` hook in shared/state wrapping fetch + SSE dispatch; B can implement projection inside its own feature and register handler, but C/D should only rely on `replyPermission`, `replyForm`, model/agent apply methods.
- `useApprovalsStore()`: pending permissions/forms maps (from hydration + SSE), actions `answerPermission`, `answerForm`, `cancelForm`, `refresh`, `openPermissionSheet(request, origin)`, `closeSheet`. C owns presentation; A/B call `openPermissionSheet`/render `PermissionCard` exported from C feature (parent wires cross-feature imports; allowed only through documented public index files).
- `useModelPicker()`: `open({mode:'session'|'default'|'switch', sessionId?, onApplied?})`, `close()`; overlay renders D's `ModelPickerSheet` at app root. B/A call `openModelPicker` on chip press. D reads session store for current model/agent and calls shared API/session store.
- `useSettings()`: `{mode:'auto'|'light'|'dark', theme: ThemeId, resolvedMode:'light'|'dark', textSize:'default'|'large', reduceMotion:boolean, rememberPasswords:boolean, defaultModel: ModelRef|null, defaultAgent: string|null, showReasoning:boolean, sendWithEnter:boolean, notifications:{finished, questions, longWork, quietHours, quietFrom, quietTo}, ...}` persisted via storage adapter (Tauri store/localStorage), applies `data-theme`, `data-mode`, `data-text-size`, `data-reduce-motion` to root. `ThemeId` is one of 31 pack ids from `shared/state/themes.ts`, default `'graphite'`; invalid stored ids fall back to Graphite. Actions include `setMode`, `setTheme`, `setTextSize`, `setReduceMotion`, `setRememberPasswords` (`rememberPasswords` defaults false).
- `useToast()`: `toast({message, tone?, action?})`.
- `usePairing()` / pairing parser in shared/api: `looksLikePairingPayload`, `parsePairingPayload`, `orderCandidates(urls, preferLoopback=true)`, `probePairing`; A uses.
- `src/features/group-c/index.ts` exports `PermissionCard`, `PermissionSheetHost` (global host in app), `FormRendererHost`; `group-d` exports `ModelPickerHost`; app mounts these hosts once.

**Cross-feature rule:** each group may only edit files under its own `src/features/group-X/**` (plus own tests). Shared files are coordinator-owned; if a shared primitive lacks something, implement a local composition using tokens rather than modifying shared files, and note it for Phase 3 reconciliation. Coordinator wires exports/imports in `src/app`.

---

## 10. Authentication, server communication, and data contracts

### 10.1 Server profile and auth

- Profile: `{id: UUID, name: string, url: string (normalized origin), username: string (default "opencode"), createdAt: number}`. Server base URL normalized: trim, require `http:` or `https:`, strip trailing `/api` and trailing slashes; reject embedded credentials/query/hash; preserve port. Default path is root.
- Every HTTP request carries **HTTP Basic auth**: `Authorization: Basic base64(username + ":" + password)`, username default `opencode`. No unauthenticated endpoints exist. Never put password or basic token in URLs or query strings (do not use EventSource `?auth_token=`; use streaming `fetch` with Authorization header).
- Headers: `Accept: application/json`; JSON writes `Content-Type: application/json`. `credentials` omitted; the live server reflects the browser Origin and allows `authorization, content-type` in CORS preflight (verified live). Because the laptop app reaches the server over the network, the server address is always the configured profile URL, never hardcoded to loopback. Timeouts: 15s default; probe 8s; SSE no overall timeout but idle watchdog 45s (server sends `: heartbeat` comments; reset timer on any bytes).
- Error classification:
  - HTTP 401 → `UnauthorizedError` → connection status `unauthorized`; screen keeps state; global banner **“Server password changed — reconnect”** action `Update password` sets route `/servers/:id?focus=password`; SSE stops reconnecting until password updated and test passes.
  - HTTP 403/404/409/400/500/503 → parse tagged JSON (`_tag`, `message`, `field`) when possible; keep HTTP status code and message for notices; 503 codes `service_starting`/`service_stopping`/`service_failed` → “Server is starting — retry in a moment.” etc.
  - Network failure/abort/timeout → `NetworkError`; connection `offline`, SSE retry backoff; requests show inline errors, never auto-retry non-idempotent writes (except probe 503 auto-retry once).
- Response envelopes: many reads are `{data: ...}`; location-scoped reads are `{location:{directory, workspaceID?, project?}, data: ...}`; writes often 204 empty body. Implement tolerant unwrap helpers where live endpoint differs (e.g. `/api/project` returns a raw array; `/api/session/{id}/diff` may return `{data}`; `/api/model` returns `{location,data}`); write explicit typed parsers/tests against recorded live fixtures (sanitized, no password).
- Password storage:
  - Browser target: profile metadata, active profile and settings use `localStorage`. The password map (`ocd.secrets.v1`) uses tab-scoped `sessionStorage` by default and is cleared when the browser tab closes; checking **“Remember the password on this computer”** (`rememberPasswords: true`, default false) persists it in `localStorage` across restarts, and unchecking moves the map back to `sessionStorage` and deletes the local copy. On startup, any legacy `ocd.secrets.v1` in `localStorage` is copied into `sessionStorage` and deleted from `localStorage` (if the opt-in is already enabled, the migrated map is then persisted in its opted-in `localStorage` location). Passwords are not encrypted; browser storage is readable by any script on the same app origin, so use a trusted browser profile and clear site data to remove saved servers and passwords. When later wrapped in Tauri, move secrets to Tauri Store / OS keyring.
  - Never send credentials anywhere except the configured server's Authorization header; never load secrets into logs, fixtures or URLs.
  - Do not embed any real password or live server credentials in source, tests, fixtures, or git. The live server password lives only outside the repo and tests must use env var or fake local profile. (For final manual verification, use the real server at runtime by entering credentials; do not commit them.)

### 10.2 Verified live API (OpenCode 2.1.1)

Verified against the live local dev server while writing this spec. **The app must never hardcode this host/port**: every request is built from the active server profile's configured base URL, and users can add/edit/switch servers over LAN/HTTPS/loopback.

Differences from older beta-18600 notes are important: live `/api/health` is **404**; use `/api/info` for probe/version. Live `/api/form` lists pending forms (`/api/form/request` 404). Live permission reply body uses **`decision`** (not `reply`). Session PATCH supports title/metadata/permissions/archived.

| Method + path | Purpose / body → response |
|---|---|
| `GET /api/info` | Probe/version: `{version:"2.1.1", pid, urls, paths, capabilities}` (no auth-free health) |
| `GET /api/pty?location[directory]=...` | `{location?, data: Pty.Info[]}` — list server PTY sessions; each `{id, title, command, args, cwd, status:"running"|"exited", pid, exitCode?, sessionID?, foregroundProcess?, size?}` |
| `POST /api/pty` | body `{command?, args?, cwd?, title?, env?, size?}`; `{}` starts the server default shell (verified live: `/usr/bin/bash -l`, cwd server directory, generated title) → `{data: Pty.Info}` |
| `GET /api/pty/{id}` | `{data: Pty.Info}` (404 when missing) |
| `PUT /api/pty/{id}` | body `{title?, size?:{rows,cols}}` → `{data: Pty.Info}` updated; used for terminal resize |
| `DELETE /api/pty/{id}` | 204; ends shell and removes retained output |
| `POST /api/pty/{id}/connect-token` | Requires request header **`x-opencode-ticket: 1`** (response ticket alone is insufficient); returns `{data:{ticket, expires_in}}`, single-use short-lived ticket (live `expires_in: 60`) |
| `WebSocket /api/pty/{id}/connect?ticket=<ticket>&cursor=<byteOffset>` | Upgrade with ticket in query; `cursor=-1` requests all retained output, otherwise resume at absolute byte offset. Server frames: UTF-8 output text, binary output, or binary frame starting `0x00` + JSON meta (live `{cursor}`) carrying absolute byte cursor; client sends raw input text frames. Server closes code 1000 on shell exit; reconnecting to an already-exited PTY closes **4404** reason `session exited` without replaying output. Live 2.1.1 CORS reflects allowed loopback origins on PTY REST including connect-token and preflight allows `authorization, content-type, x-opencode-ticket`. |
| `GET /api/session?limit=50&order=desc&search=&cursor=&archived=false&parentID=null` | List sessions `{data: Session.Info[], cursor:{previous?,next?}}`; cursor alone for next page; session id desc newest first. Live Session.Info fields: `id, projectID, agent, model, cost, tokens, outcome, time{created,updated,idle?,viewed?,archived?}, title?, metadata?, permissions?, location{directory,workspaceID?}, parentID?, ...`. Busy is not a field; derive from `/api/session/active` + events. |
| `GET /api/session/active` | `{data: { "ses_...": {type:"running"} | ...}}` active session map |
| `POST /api/session` | body `{title?, agent?, model?:{id,providerID,variant?}, location?:{directory,workspaceID?}, metadata?}` → `{data: Session.Info}` |
| `GET /api/session/{id}` | `{data: Session.Info}` (404 `SessionNotFoundError`) |
| `PATCH /api/session/{id}` | body `{title?, metadata?, permissions?, archived?}` → 204/updated; used for rename |
| `DELETE /api/session/{id}` | 204; deletes children too |
| `GET /api/session/{id}/message?limit=200&order=desc` | `{data: Message[], cursor}`; 10 variants: user/assistant/synthetic/system/skill/shell/agent-switched/model-switched/location-switched/compaction/idle. Use cursor pages for history. |
| `POST /api/session/{id}/prompt` | body `{id?, text, files?:[{uri,name?,description?,mention?}], agents?, skills?, metadata?, delivery?:"steer"|"queue", resume?}` → inbox item `{data:{id, sessionID, timeCreated, type:"user", payload:{text,...}, delivery}}`; 200 immediate; 409 on duplicate client id |
| `POST /api/session/{id}/interrupt` | `{interrupted: boolean}`; optional `?continue=true` |
| `GET /api/session/{id}/inbox` | `{data: InboxItem[]}`; items `{id,sessionID,timeCreated,type:"user"|"synthetic"|"compaction"|"move",payload,delivery}` |
| `PATCH /api/session/{id}/inbox/{inboxID}` | body `{delivery:"steer"|"queue"}` → 204; 409 if already delivered |
| `DELETE /api/session/{id}/inbox/{inboxID}` | 204; 409 if already delivered |
| `POST /api/session/{id}/model` | body `{model:{id,providerID,variant?}}` → 204 |
| `POST /api/session/{id}/agent` | body `{agent: string}` → 204 |
| `POST /api/session/{id}/view` | body `{idle: epochMs}` → 204 (best effort) |
| `GET /api/model` | `{location?, data: Model.Info[]}`; fields include `id, modelID, providerID, name, family?, capabilities, variants:[{id,settings?}], cost:[{input,output,cache?}], status, enabled, limit{context,input,output?}, ...`. Live enabled models include `big-pickle`, `deepseek-v4.1-flash-free` (variants low/high/max), `muse-ember-1.1-free`, `subq-savant-1.4-free`, `flint-v1.1-free`, etc. Never hardcode; always load. |
| `GET /api/model/default` | `{location?, data: Model.Info}` default model |
| `GET /api/agent` | `{data?: Agent.Info[]}` live agents `build/general/explore/plan` visible; internal `compaction/title/summary` hidden. Agent fields include id, description?; filter hidden/internal. |
| `GET /api/project` | **raw array** `[{id, canonical, vcs?, name?, time?, sandboxes?}]`; derive display basename from `name || basename(canonical)`. |
| `GET /api/permission/request?location[directory]=...` | `{location, data: Permission.Request[]}` pending permissions for location/default. Request fields §10.4. |
| `GET /api/session/{id}/permission` | `{data: Permission.Request[]}` for one session |
| `POST /api/session/{id}/permission/{requestID}/reply` | body **`{decision:"once"|"always"|"reject", message?: string}`** → 204. (Legacy beta used `reply`; live 2.1.1 uses `decision`.) |
| `GET /api/permission/saved?projectID=` | `{data: SavedPermission[]}` (not displayed; out of scope) |
| `GET /api/form?location[directory]=...` | pending forms `{location?, data: Form.Info[]}` (live) |
| `GET /api/session/{id}/form` | `{data: Form.Info[]}` pending forms session |
| `POST /api/session/{id}/form/{formID}/reply` | body `{answer:{...}}` → 204; 400 `FormInvalidAnswerError`, 409 `FormAlreadySettledError` |
| `POST /api/session/{id}/form/{formID}/cancel` | → 204 |
| `GET /api/session/{id}/diff` | `{data?: FileDiff.Info[]}` (live example returned `{data:[]}`); optional `from,to,context` query |
| `GET /api/vcs/diff?mode=working|branch|committed&location[directory]=...` | VCS diff `{location, data: FileDiff.Info[]}` (not used by Review initial scope) |
| `GET /api/event` | SSE stream, text/event-stream; Basic auth; see §10.3 |

Location scoping: endpoints marked location-scoped accept deep query `location[directory]=<abs path>` (URL encoded). For session-scoped calls session id determines location. For model/agent/pick lists, pass active session directory when known; project list no location required. Pending permissions/forms global endpoints are location-scoped; merge per-session lists on hydrate (see §15).

### 10.3 SSE protocol

- Connect with `fetch(base + '/api/event', {headers:{Authorization, Accept:'text/event-stream'}, signal})`; read response body via `ReadableStream` + `TextDecoder`, split frames on blank lines; parse lines starting `data:` (JSON; concatenate multi-line `data:` per SSE spec); ignore comment lines `: heartbeat` except to reset idle watchdog; tolerate large events (no small line cap). EventSource cannot set Authorization, so do not use it.
- First event after connect is `server.connected` (`data:{}`). The stream is **volatile and not replayed**: events during disconnect are lost; on every reconnect (and on `server.connected`) refetch sessions, active, messages for open session, inbox, pending permissions + forms.
- Envelope: `{id, created, type, location?: {directory, workspaceID?}, metadata?, data, durable?: {aggregateID, seq, version}}`. Deltas/status/permission/form events are ephemeral (no `durable`); durable events carry seq. Ignore events for other locations? Do not blanket filter by location because global config/project events may omit it; for session events filter by known session IDs/sessionID payload; update stores only for relevant data. Keep handler tolerant of unknown event types (ignore, log once in dev, never crash).
- Event types to handle (core):
  - Session list/lifecycle: `session.created`, `session.renamed`, `session.deleted`, `session.moved`, `session.status` `{sessionID,status:{type:"idle"|"busy"|"retry",...}}`, `session.execution.started/succeeded/failed/interrupted` (`failed` has `error`, `interrupted` has `reason`), `session.usage.updated` ephemeral `{cost,tokens}`.
  - Streaming: `session.step.started` `{sessionID, assistantMessageID, agent, model, snapshot?}`, `session.step.streamed`, `session.step.ended` `{..., finish, rawFinish?, cost, tokens, files?, snapshot?}`, `session.step.failed` `{..., error}`, `session.text.started/delta/ended` `{assistantMessageID, ordinal, delta|text, state?}`, `session.reasoning.started/delta/ended`, `session.tool.input.started/delta/ended` `{assistantMessageID,id,name|delta|text}`, `session.tool.called` `{assistantMessageID,id,input,executed,state?}`, `session.tool.progress` `{assistantMessageID,id,metadata}`, `session.tool.success` `{...,content,metadata,executed}`, `session.tool.failed` `{...,error,content?,metadata?,executed}`, `session.retry.scheduled` `{...attempt,at,error}`.
  - Context/events: `session.synthetic`, `session.skill.activated`, `session.shell.started/ended`, `session.compaction.started/ended/failed` (ignore delta), `session.inbox.enqueued/delivered/cancelled/delivery.changed`, `session.agent.selected`, `session.model.selected`, `session.message.content.updated`, `session.instructions.updated` (ignore), `session.viewed` (ignore local view).
  - Requests: `permission.asked` (payload = full Permission.Request), `permission.replied` `{sessionID, requestID, reply|decision?}` (tolerate either), `form.created` `{form:Form.Info}`, `form.replied` `{id, sessionID, answer}`, `form.cancelled` `{id, sessionID}`.
  - Catalog ping `agent.updated`, `model.updated?`, `config.updated` → invalidate/reload cached models/agents if needed; unknown types ignored.
  - `session.idle` deprecated; tolerate as busy clear.
- Live 2.1.1 note: older notes mention `session.status` may not be emitted on some versions; derive busy from execution events and `/api/session/active` hydration. Handle both.
- Durable session log `/api/experimental/session/{id}/log?after=<seq>&follow=true` exists in OpenAPI 2.1.1; **not required** for initial implementation (global SSE + refetch on reconnect + message refetch is the contract). Listed as optional robustness improvement.

### 10.4 Permission and form shapes

**Permission.Request** (also `permission.asked` payload):
```json
{
  "id": "per_...",
  "sessionID": "ses_...",
  "action": "bash",
  "resources": ["npm test"],
  "save": ["npm test"],
  "metadata": {},
  "source": {"type": "tool", "messageID": "msg_...", "id": "call_..."},
  "message": "optional human context"
}
```
`action` examples: read, edit, bash, webfetch, etc. `resources` and `save` may be absent/empty; tolerate. Reply `decision` enum once/always/reject. On reject, `message` is shown to model; trim/omit empty.

**Form.Info** and fields per §7.4/protocol notes: fields union string/number/integer/boolean/multiselect/external; `when: [{key, op:"eq"|"neq", value}]` (ALL must hold; inactive excluded from validation/payload); answers object only active answered fields (for boolean include false when answered; string empty? Exclude empty optional fields or send `""`? Spec: include required answered values; include optional fields only if non-empty / explicitly toggled; boolean include current value only if field active and answered/default? Native sends answers for fields; keep all active fields with defined values, omit inactive/undefined). Reply endpoint live path §10.2.

### 10.5 Message projection and tool state (B reference)

- `Session.Message.Info` variants (live 2.1.1 union includes `idle`): `user {text, files?, agents?, skills?}`, `assistant {agent, model, content:[{type:"text",text,state?}|{type:"reasoning",text,state?,time?}|{type:"tool",id,name,executed?,state,time}], finish?, cost?, tokens?, error?, retry?, snapshot?, time:{created,streamed?,completed?}}`, `synthetic {text, description?}`, `system {text, description?}`, `skill {skill, name, text}`, `shell {shellID, command, status, exit?, output?:{output,cursor,size,truncated}, time}`, `agent-switched {agent, previous?}`, `model-switched {model, previous?}`, `location-switched {location, projectID?, subpath?, previous?}`, `compaction {status, reason, summary?/recent?/error?}`, `idle {outcome:"succeeded"|"failed"|"interrupted", error?}`.
- `ToolState` discriminant `status`: `streaming {input: raw JSON string}`; `running {input, metadata}`; `completed {input, content: [{type:"text",text}|{type:"file",uri,mime,name?}], metadata?}`; `error {input, error:{type,message,status?}, content?, metadata?}`. Note live 2.1.1 message payloads may encode state differently in projection; always inspect actual shape from `/message` fixtures and handle both `state.status` and direct fields; write a tolerant parser and tests using sanitized live fixtures.
- Timestamps epoch ms; money USD number; tokens `{input, output, reasoning, cache:{read,write}}`.

### 10.6 Human-readable time and formatting helpers

- Relative time helper as §5.4; durations: `<1s` `0.4s`? Use compact: under 60s one decimal (`1.2s`), under 1h `1m 4s`, else `1h 2m`. Elapsed timers update every second while running. Cost/tokens not displayed in scope except optional session metadata; do not invent token counters.

---

## 11. Keys, accessibility, and testing hooks

Stable `data-testid` / element ids for automation (kebab-case; mirror native conceptual keys where known):

- Welcome: `welcome-question`, `welcome-choices`, `welcome-primary`, `welcome-demo`.
- Servers: `servers-list`, `server-row-<id>`, `server-add`, `server-pairing-paste`, `server-pairing-input`, `server-pairing-notice`, `server-pairing-failure`, `server-address-field`, `server-name-field`, `server-username-field`, `server-password-field`, `server-password-paste`, `server-password-visibility`, `remember-password-checkbox`, `server-probe-verdict`, `server-save`, `server-cleartext-toggle`, `server-remove`.
- Home: `home-header`, `home-search`, `home-terminal`, `home-settings`, `home-filter-all`, `home-filter-running`, `home-right-now`, `needs-decision-card-<id>`, `home-session-row-<id>`, `home-all-conversations`, `home-fab-new`, `home-empty`.
- All conversations: `conversations-search`, `conversations-list`, `conversations-empty`, `conversations-load-more`.
- New conversation: `new-conversation-project`, `project-sheet`, `new-conversation-composer`, `new-conversation-send`.
- Conversation: `chat-screen`, `chat-title`, `chat-back`, `chat-changes-button`, `chat-menu`, `chat-transcript`, `chat-message-<id>`, `assistant-step-<id>`, `chat-text-block-<id>-<ordinal>`, `chat-reasoning-<id>-<ordinal>`, `tool-card-<callId>`, `tool-group-<id>`, `shell-card-<shellId>`, `transcript-notice-<id>`, `transcript-marker-<type>-<id>`, `compaction-<status>-<id>`, `chat-jump-latest`, `chat-failed-notice`, `chat-retry`, `chat-switch-model`, `chat-composer`, `composer-input`, `composer-attach`, `composer-approvals`, `composer-model-chip`, `composer-mic`, `chat-send-button`, `chat-stop-button`, `send-delivery-menu`, `send-delivery-steer`, `send-delivery-queue`, `pending-send-<id>`, `pending-send-actions`, `chat-permission-card-<id>`, `chat-rename-dialog`, `chat-delete-dialog`.
- Requests/permissions/forms: `requests-screen`, `request-permission-<id>`, `request-form-<id>`, `requests-empty`, `permission-card-<id>`, `permission-sheet`, `permission-title`, `permission-resources`, `permission-source-chip`, `permission-apply-bar`, `permission-allow-once`, `permission-allow-always`, `permission-reject`, `permission-reject-message`, `permission-reject-send`, `permission-reject-back`, `permission-always-confirm`, `permission-always-cancel`, `permission-always-confirm-button`, `form-sheet`/`form-dialog`, `form-title`, `form-field-<key>`, `form-error-banner`, `form-apply-bar`, `form-submit`, `form-cancel`, `form-request-card-<id>`.
- Review: `review-screen`, `review-summary`, `review-guided-toggle`, `review-file-list`, `review-file-row-<file>`, `review-file-header`, `review-viewed-toggle`, `review-diff-toolbar`, `review-mode-unified`, `review-mode-split`, `review-hunk-prev`, `review-hunk-next`, `review-copy-patch`, `review-diff-<file>`, `review-comment-add`, `review-comment-input`, `review-comments`, `review-done`, `review-send-comments`, `review-ask-file`.
- Settings/model/voice: `settings-hub`, `settings-search`, `settings-row-server`, `settings-row-agent`, `settings-row-conversations`, `settings-row-app`, `settings-row-help`, `appearance-screen`, `appearance-tab-<name>`, `appearance-mode-<auto|light|dark>`, `theme-card-<id>`, `appearance-see-all-themes`, `appearance-themes-sheet`, `appearance-theme-row-<id>`, `appearance-style-<solid|glass|paper|brutal|signal|soft>`, `appearance-background-<plain|custom>`, `appearance-text-size-default`, `appearance-text-size-large`, `appearance-reduce-motion`, `notifications-screen`, `notification-<finished|questions|long-work|quiet-hours>`, `quiet-from`, `quiet-to`, `notification-test`, `voice-screen`, `voice-unavailable`, `agent-settings`, `model-picker-sheet`, `model-picker-title`, `model-picker-search`, `model-option-<provider>-<id>`, `model-picker-server-default`, `agent-option-<id>`, `thinking-level-<variant|default>`, `model-picker-apply-bar`, `model-picker-apply`, `model-picker-retry`, `switch-model-sheet`.
- Terminal: `terminal-screen`, `terminal-refresh`, `terminal-new`, `terminal-empty`, `terminal-empty-new`, `terminal-tab-<id>`, `terminal-status`, `terminal-close`, `terminal-close-dialog`, `terminal-close-confirm`, `terminal-close-error`, `terminal-session`, `terminal-xterm`, `terminal-connecting`, `terminal-reconnecting`, `terminal-error`, `terminal-retry`, `terminal-exited-banner`, `terminal-exited-state`, `terminal-load-error`, `terminal-refresh-error`, `terminal-action-error`, `terminal-offline`.

Accessibility:
- Semantic headings, landmarks (`main`, banner), button labels; all dialogs/sheets `role="dialog"` `aria-modal="true"` with labelled title; focus trap and restore; Escape closes dismissible overlays; visible focus rings; Escape inside `.xterm` does not trigger the global focus-blur shortcut; `aria-live` for toasts/streaming status (coarse: e.g. “Assistant is working” not every token); switches/radios proper roles; icons decorative `aria-hidden` unless button label; color contrast meets AA for text tokens; targets ≥48px hit.

---

## 12. Phase 2 execution contract (branches and shared library)

1. Coordinator builds the scaffold + `shared/tokens.css` + shared UI/API/state + placeholder routes/screens before launching Phase 2.
2. Four agents work in separate git worktrees/branches created from the shared baseline:
   - `feat/group-a-pairing-sessions` → `src/features/group-a/**`
   - `feat/group-b-conversation` → `src/features/group-b/**`
   - `feat/group-c-review-approvals` → `src/features/group-c/**`
   - `feat/group-d-settings-models-voice` → `src/features/group-d/**`
3. Every agent has this spec, access to the reference screenshots in `/tmp/ocm_ref/` if present, and the shared component contract (§9). No agent invents spacing/colours/fonts; use shared components/tokens. Shared files are read-only to agents; report needed shared changes instead of editing them. Each agent updates only its route screen modules/exports; coordinator owns `src/app` routing glue.
4. Live server tests: app must work against a real OpenCode 2.1.1 server reachable from the browser, configured at runtime by entering its address and password (for local verification the dev server is `http://127.0.0.1:4097`; do not hardcode it in app code or fixtures). Never commit password; enter it through the UI/secure runtime setup. Use real endpoints for screens; errors/empty states must be truthful.
5. Agent deliverables: feature implementation, feature-local tests for state machines/projection/parsers, and a short `NOTES.md` in the feature directory listing open issues/assumptions. Run `npm run build` and typecheck in its worktree (share parent `node_modules` via symlink if disk constrained).
6. Phase 3 merge branches into local `master` (no remote), reconcile imports/hosts, run token enforcement lint, unit tests, build, and run every route against the real server via the Vite dev server. Do **not** attempt Tauri compilation. Verify `src-tauri/tauri.conf.json` exists and is coherent, and verify the README contains the laptop wrapping instructions.

---

## 13. Acceptance checklist (Phase 3 verification)

- [ ] First run with no saved profile → `/welcome`; CTA opens Add server; paste pairing code from real server connects and saves; manual address + password works; wrong password shows exact verdict; 401 mid-session shows password-changed banner and stops reconnect.
- [ ] Saved servers list/add/edit/switch/remove work; cleartext non-loopback requires consent; password never visible in DOM/log/URL except explicit reveal toggle.
- [ ] Home loads real sessions, shows active sessions from `/api/session/active` + live events, filters, empty/loading/error/offline states, footer, FAB; home updates live when sessions start/finish/rename/delete/permission arrives.
- [ ] All conversations search/paginate against server; no-result/error/offline states.
- [ ] New conversation creates real session with selected project and sends first prompt; project picker/error/retry works.
- [ ] Conversation hydrates history, streams text/reasoning/tool calls live from real server (including permission prompts), shows tool cards/output/errors, Stop/steer/queue/pending strip, jump-to-latest, retry/switch model, rename/delete; reconnect refetches without duplicates; 404/error/offline states.
- [ ] Requests hub hydrates pending permissions/forms; permission card/sheet allow once/always/reject with message hits real reply endpoint (`decision`); always confirm; source chip scrolls to tool; handled-elsewhere dismissal; forms render all field types, `when` logic, validation, reply/cancel against server.
- [ ] Review loads real session diff, renders unified/split, viewed state, comments, send comments as real prompt, ask about file; empty/error/offline/copy patch states.
- [ ] Settings hub/search, Agent, Conversation defaults, This app, Appearance (Auto/Light/Dark + all 31 selectable dark/light theme packs + live previews/all-themes sheet + text size + reduce motion), Notifications persistence + quiet hours validation + honest in-app test, Voice honest unavailable, About diagnostics work. Model picker loads real models/agents, search, thinking variants, session apply via real `/model` and `/agent`, default model local apply, Switch model retry flow; loading/empty/error/offline states.
- [ ] Terminal (`/terminal`) reached from Home: lists, creates, attaches, resizes, switches tabs, closes/confirms and deletes real server PTYs, renders live output and sends input, handles connecting/reconnecting/exited/read-only/error/offline/401 states, follows theme/mode/text-size/reduced-motion settings live, and never fakes a local shell.
- [ ] Tokens: no raw hex outside tokens.css; no off-scale spacing/font sizes; light/dark screenshots/visual checks consistent; reduced motion disables animations; keyboard focus/aria checks pass.
- [ ] `npm run build`, typecheck, unit tests (`npm test`, including theme persistence and terminal protocol/session/screen tests) pass; `npm run lint:tokens` passes; PTY REST/WebSocket API and loopback CORS preflight verified live against OpenCode 2.1.1; app routes verified on Vite dev server against real OpenCode server with runtime-configured address (automated xterm rendering/E2E is covered by component tests with mocked xterm/WebSocket if no headless browser is installed); `src-tauri/tauri.conf.json` and README wrapping section present; no Tauri/Rust compilation attempted; never mock server success.

---

## 14. Technical environment notes and blockers (recorded at Phase 1)

- Environment: Ubuntu 24.04.5 LTS aarch64, Node v24.21.0, npm 11.19.0; no pnpm; no Rust or WebKitGTK/GTK dev libraries. **Per user direction, do not attempt Tauri compilation or Rust toolchain setup.** Browser/Vite dev server is the verification target; Tauri packaging is documented for a real laptop only.
- Disk was tight (~855 MB free); `/root/.npm` cache is reclaimable safely before installing frontend dependencies. Keep dependencies lean.
- No display/chromium/playwright/xvfb-run found at Phase 1; GUI verification may require installing lightweight tooling or using Vite preview + DOM/unit tests if headless browser cannot be installed within memory/disk limits.

---

## 15. Open questions (not invented; to verify or report)

1. **Tauri 2 packaging is deferred by decision** — not compiled/tested on this phone (no Rust/WebKitGTK). Browser build is the verified target. `src-tauri/tauri.conf.json` and the README describe the later wrapping steps on a real laptop; a real laptop must supply Rust/Cargo and system WebKitGTK/GTK dependencies at that time.
2. **Native wide-screen layout** — exact native multi-pane/wide layouts for chat/home/settings were not fully observable. The centered-column + wide review adaptation in §1.3 is our defined desktop design; if strict native wide parity is required, more reference evidence is needed.
3. **Voice capture/transcription** — native uses Android on-device speech models; no desktop speech engine verified. Settings screen is honest/disabled; actual dictation requires choosing a Linux-compatible engine (e.g. local whisper build + mic permission) and model download/licensing story. Currently open/deferred.
4. **OS notifications / background checks / quiet hours** — native relies on Android notification system; Tauri notification plugin + Linux DBus delivery and app-background behavior unverified. Current scope only persists preferences and drives in-app alerts; OS integration open.
5. **Theme packs** — all 31 reference pack names are implemented as selectable dark/light palettes with derived semantic roles in `tokens.css` (Graphite default); generated packs are approximations of each pack's colour direction rather than pixel-matched ports of unobserved native palettes. Visual style schools (Glass, Paper, Brutal, Signal, Soft) and custom backgrounds remain deferred and shown disabled honestly.
6. **Native demo (“Just show me”)** — full demo dataset/flow not captured; button shows an honest disabled-feature notice rather than mocked conversations.
7. **Intent grouping in Review** — live `FileDiff.Info` has only file/patch/additions/deletions/status; no “agent intent” metadata. We group neutrally by status/directory and document this; native intent grouping data source is unknown.
8. **Saved permissions management** — native mentions Settings → Saved permissions; no such screen in our scope. We removed the dead reference from permission copy and use server `POST decision` always; a management UI can be added later using `GET /api/permission/saved` and `DELETE /api/permission/saved/{id}`.
9. **Pending permission/form global listing** — global endpoints `/api/permission/request` and `/api/form` are location-scoped and return the default/project location; we merge per-session endpoints for known sessions on hydration. Reliable all-project discovery without enumerating sessions may need server support; verify during Phase 3.
10. **OpenCode version compatibility** — target is live 2.1.1 only (OpenCode 2). Older beta/v1 servers may differ (`/api/form/request`, reply `reply` vs `decision`, health path); our app treats non-2.1-compatible/incompatible servers with an honest error; v1 support deferred.
11. **Attachments/composer parity** — implemented via HTML file input + data URI; native file/mention/slash-command UX and drag/drop not fully reproduced. Slash commands, skills and @-mentions deferred.
12. **Message payload encoding variants** — live 2.1.1 message projection may encode tool state/message metadata slightly differently than older beta schema; B must validate against sanitized live fixtures and make parser tolerant; unresolved edge shapes will be recorded during implementation.
13. **Localization/RTL** — native supports Arabic and other locales; this build is English LTR only. Arabic fonts/RTL deferred.
14. **Browser target / Tauri deferred** — the browser on the Vite dev server is the required target for this build. Tauri remains the documented future wrapper (`src-tauri/tauri.conf.json` + README); no Rust compilation is attempted and no framework is switched.
15. **Desktop app icon/branding assets** — clean-room app icon not designed/copied; use a simple generated text/monogram placeholder favicon/icon unless a clean-room mark is provided, and do not copy native launcher assets.
16. **Terminal browser verification** — PTY REST/WebSocket protocol, ticket requirement, frame meta cursors, exit/reconnect semantics and CORS preflight for loopback origins were verified live against OpenCode 2.1.1. No headless browser is installed in this environment, so xterm rendering/fit and full interactive browser PTY behavior are verified by component tests with mocked xterm/WebSocket plus live API scripts, not an automated real-browser E2E run. Non-loopback app origins may be rejected by the server's CORS policy; Tauri WebSocket CSP/packaging remains deferred.
