# OpenCode Desktop

This is an unofficial desktop port of the OpenCode mobile client's interface (dzianisv/opencode-mobile), built on MIT-licensed work — Copyright (c) 2026 VIBE TECHNOLOGIES, LLC.

A clean-room, browser-first desktop client for **OpenCode 2** servers, built with React, TypeScript and Vite. It reproduces the screens, flows and visual language described in [`docs/phase-1-spec.md`](docs/phase-1-spec.md) without reusing any code or assets from the Android reference app, and adds selectable theme packs plus a browser terminal backed by real OpenCode 2 PTY sessions.

The browser build on the Vite dev server is the verified target. A Tauri 2 wrapper configuration is included for packaging on a real laptop later; see [Wrapping with Tauri 2 later](#wrapping-with-tauri-2-later).

## What it does

- **Server profiles and pairing** — first-run flow, saved server list, Add/Edit server with pairing-code paste or manual address/username/password entry, probe-before-save, and a Home server switcher.
- **Conversations** — Home and All conversations with search and running-session filtering, per-session and new-conversation drafts, inline decision cards, and a new-conversation flow with default model/agent support.
- **Live conversation view** — SSE streaming assistant text and reasoning, Markdown, tool and shell cards, transcript notices/markers, Stop/steer/queue, pending/offline sends, jump-to-latest, and conversation rename/delete.
- **Composer and attachments** — Enter to send, Shift+Enter for a newline, Ctrl/Cmd+Enter to force-send, up to five attachments (20 MB each) with image previews, and per-conversation draft-plus-attachment persistence with a visible 2 MB per-draft storage budget warning.
- **Requests and review** — Requests hub for pending permissions and forms; permission review sheet with Allow once / Always allow / Reject; dynamic form renderer; Changes/Review with file list, unified/split diffs, viewed state, local comments, copy patch, ask-about-file, and sending review comments.
- **Settings and desktop conveniences** — searchable settings hub, agent and conversation defaults, all 31 selectable dark/light theme packs with live previews (Graphite remains the default), notification preferences, honest voice-unavailable screen, model picker with thinking variants, explicit opt-in browser notifications when the tab is unfocused, and global keyboard shortcuts.
- **Browser terminal** — `/terminal` lists, creates, resizes, closes and attaches to real server PTY sessions over the OpenCode 2 PTY REST + ticket-authenticated WebSocket API, rendered with xterm.js. It supports tabs, live input/output, retained output, auto-reconnect with cursor resume, read-only exited shells, and terminal colours that follow the active theme, mode, text size and reduced-motion setting. No local fake shell is used.

## Running it on your own machine

Install the OpenCode agent on that machine, start it so it listens on 127.0.0.1:4097, run npm install and npm run dev here, open the app and enter that address.

## Run in the browser

Requirements: Node.js 20+ and npm.

```bash
npm install
npm run dev
```

Open <http://127.0.0.1:1420>. The app starts with an empty runtime profile: enter your server address and password in the UI, or paste a pairing payload. **No real server address, username or password is hardcoded as a default or committed in fixtures; tests use fake values.** The `http://127.0.0.1:4097` text in the Add-server address field is inert placeholder copy from the spec, never a functional default.

The server must be an OpenCode 2 server with HTTP Basic auth (verified live against OpenCode 2.1.1; default username `opencode`). For a local server, the address is typically `http://127.0.0.1:4097`, but you can add any reachable loopback, LAN or HTTPS address and switch between saved servers under **Servers**.

### Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Vite dev server on `127.0.0.1:1420` |
| `npm run build` | Type-check and build to `dist/` |
| `npm run preview` | Preview the production build on `127.0.0.1:4173` |
| `npm run typecheck` | TypeScript project build check |
| `npm test` | Vitest unit tests (jsdom) |
| `npm run lint:tokens` | Fail on raw colour literals or raw font-size values outside `src/shared/tokens.css` |

## Project layout

| Path | Contents |
| --- | --- |
| `src/app/` | App shell, routing, error boundary, global shortcuts and notification host |
| `src/features/group-a/` | Welcome, servers, server editor/switch, Home, All conversations, New conversation |
| `src/features/group-b/` | Conversation screen, transcript projection, streaming, tool/shell cards, composer, drafts and attachments |
| `src/features/group-c/` | Requests hub, permission/form cards and renderer, Changes/Review and review storage |
| `src/features/group-d/` | Settings hub and screens, appearance and theme selection, notifications, model picker, voice placeholder and About |
| `src/features/terminal/` | `/terminal` PTY screen and session lifecycle, frame protocol, xterm appearance bridge and token-only terminal styles |
| `src/shared/` | Theme tokens, UI primitives, API/SSE/PTY/diff clients, storage/state stores and utilities |
| `docs/phase-1-spec.md` | Locked product, interaction and honesty contract |
| `src-tauri/tauri.conf.json` | Tauri 2 wrapper configuration for later desktop packaging |

## Verification

The browser build on the Vite dev server is the verified target; no packaged Tauri binary is produced in this repository yet. Current automated coverage is 27 Vitest files with 176 tests (`npm test`) spanning URL/pairing parsing, HTTP/SSE/diff/PTY clients, session/local secret storage and fallback behavior, password-storage migration, draft persistence limits, transcript projection, notifications, shortcuts, permissions/forms, review storage, theme persistence and the terminal screen/session lifecycle (with mocked xterm/WebSocket) and settings/model-picker screens. `npm run lint:tokens`, `npm run typecheck` and `npm run build` cover token discipline, types and the production bundle. The PTY REST/WebSocket protocol and browser preflight headers were also verified live against OpenCode 2.1.1; no headless browser is installed here, so interactive xterm rendering is covered by component tests rather than an automated browser screenshot.

## Configuration and local data

- **Server profiles** are runtime data: name, normalized origin URL, username, and an active-profile pointer.
- **Passwords** are stored in tab-scoped `sessionStorage` by default so they are cleared when the browser tab closes. Checking **Remember the password on this computer** on the connect form opts into keeping the password map in `localStorage` across restarts; unchecking it moves the secrets back to `sessionStorage` and deletes the local copy. On startup, any legacy `ocd.secrets.v1` left in `localStorage` is migrated into `sessionStorage` and removed from `localStorage`. Passwords are sent only in the `Authorization: Basic …` header to the configured server and never appear in URLs, logs, fixtures or source. Streaming uses `fetch` with an Authorization header, not `EventSource`.
- **Other local state** (settings, review comment/viewed state, drafts and attachment data) also uses the small storage adapter over `localStorage`.
- **Drafts and attachments** persist per conversation (and for the new-conversation draft) across failures, reloads and route changes. Each draft plus its attachments is limited to **2 MB measured as serialized UTF-16 JSON bytes** (`JSON.stringify(value).length * 2`), chosen to fit comfortably inside the typical ~5 MB origin-wide `localStorage` quota shared with profiles, settings, review data and other drafts. Over-limit or failed writes keep the in-memory draft usable and show a visible inline warning rather than silently dropping it.

> **Privacy caveat — browser storage is not a secure vault.** Browser storage is readable by any script running on the same app origin and is not encrypted at rest. Passwords stay in tab-scoped `sessionStorage` by default, but they remain readable while that tab is open; opting into “Remember the password on this computer” keeps them in `localStorage` across restarts until cleared. Use the browser build on a trusted laptop/profile, avoid shared kiosk browsers, and clear site data to remove saved servers and passwords. When wrapping the app in Tauri, move secrets to the Tauri Store plugin backed by the OS keyring/secure storage rather than leaving them in web storage.

The app never reaches a server until you add and activate a profile. Offline, unauthorized (401) and server-starting states are shown as honest in-app notices with retry/update-password actions.

## Design tokens and UI contract

`src/shared/tokens.css` is the single source of truth for the Graphite default palette, 31 theme-pack palettes with dark and light tokens, derived semantic roles, typography, spacing, radii, sizes and motion. The active palette is selected through `data-theme` on the document root (stored in settings; Graphite is the default). Shared primitives live in `src/shared/ui/`, API/state in `src/shared/api/` and `src/shared/state/`, and screen groups under `src/features/group-{a,b,c,d}/` plus `src/features/terminal/`. Raw hex/rgb/hsl colours and raw `font-size` values outside `tokens.css` are rejected by `npm run lint:tokens`. Fonts (Geist and Geist Mono) and icons (lucide-react) are bundled locally, and xterm.js supplies the terminal UI; no other UI CSS framework or copied reference assets are used.

## Scope and honest limits

The Phase 1 specification is the authority for the complete screen inventory, API contracts and deferred items, except where the later desktop extensions documented here and in the spec add browser notifications, keyboard shortcuts, full draft-plus-attachment persistence, all 31 theme packs and the browser terminal. In particular:

- Voice typing capture is not implemented; the Voice settings screen and composer mic button explain this honestly and never request a microphone permission.
- **Browser notifications** use the Web Notifications API when this tab isn't focused and permission has been granted. Permission is requested only from the explicit **Settings → Notifications** button, never automatically on page load. Finished runs, permission/form requests and failed runs raise a notification with the session title and one line of context; clicking it focuses the tab and opens that session. Denied or unsupported browsers fall back silently while keeping in-app alerts working. Long-work checks run only while the app is open; background checks, service-worker delivery and packaged-Tauri notification integration remain deferred.
- **Desktop keyboard shortcuts** are listed in Settings: composer `Enter` sends / `Shift+Enter` adds a newline / `Ctrl/Cmd+Enter` force-sends; `Esc` closes any open sheet, dialog or menu and otherwise clears focus; `↑/↓` move through focused Home and All-conversations session rows; `/` focuses conversation search on Home and All conversations; `Ctrl/Cmd+K` opens jump-to-session search from anywhere.
- **Appearance** offers all 31 theme packs in Appearance and its “See all themes” sheet, each with dark and light palettes applied through `data-theme`; selection persists in local settings and updates the preview, app tokens and an open terminal live. **Graphite** remains the default. Style schools beyond **Solid**, custom backgrounds, Arabic/RTL and other locales are still deferred and shown honestly as unavailable.
- **Browser terminal** requires a live OpenCode 2 server with the PTY endpoints (verified against 2.1.1) and uses real server-side shells through `/api/pty` plus ticket-authenticated WebSockets. It is not a local shell emulator. Shell processes live on the server; closing a terminal deletes its retained output and ends the process. Reconnect with cursor resume is best effort (up to three automatic attempts, then a manual Retry), and terminals already exited when opened show a read-only exited state without replaying history. Browser support depends on WebSocket and xterm.js support, and the server must allow the app origin through CORS (the local OpenCode server allows loopback origins).
- Review covers file list, unified/split diffs, viewed state, local comments, copy patch, and asking/sending comments. It does not attach native review-intent metadata.
- Slash commands, skills, `@`-mentions and localization/RTL are out of scope for this build.
- Settings does not include a screen for removing saved permissions; phone-side setup, QR pairing on a phone, and native wide-pane parity are not represented as working.
- Tauri/Rust compilation is intentionally not attempted in this environment.

## Wrapping with Tauri 2 later

This repository leaves `src-tauri/tauri.conf.json` ready for a Tauri 2 shell, but no Rust code is created or compiled here. `src-tauri/tauri.conf.json` sets:

- `devUrl: http://localhost:1420` and `frontendDist: ../dist`
- window title **OpenCode Desktop**, 1180×820, minimum 960×640
- CSP allowing `connect-src` to user-configured `http://*` / `https://*` servers, `ws://*` / `wss://*` for PTY WebSockets, and `ipc:` / `http://ipc.localhost` for future commands

On a real laptop:

1. Install prerequisites:
   - **Rust** at least Tauri 2's MSRV (install via `rustup`, `cargo --version` works).
   - **Linux:** WebKitGTK 4.1 and GTK dev packages plus Tauri's usual build tools, e.g. on Debian/Ubuntu: `libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev`.
   - **macOS:** Xcode Command Line Tools.
   - **Windows:** MSVC build tools and WebView2 runtime.
2. From the repo root install frontend dependencies and confirm the web build: `npm install && npm run build`.
3. Add the minimal Tauri Rust shell next to the existing config (`src-tauri/Cargo.toml`, `src-tauri/src/main.rs`, and app icons) using the Tauri 2 CLI (`npx @tauri-apps/cli@^2 init` from the repo root, keeping the existing `src-tauri/tauri.conf.json` settings), or scaffold those files by hand from Tauri 2's documented minimal app template. The `beforeDevCommand`/`beforeBuildCommand` entries run Vite/npm for you; if you prefer to run Vite yourself for dev, remove `beforeDevCommand` and start `npm run dev` separately.
4. Develop with `npx tauri dev`; package with `npm run build && npx tauri build`.

Before shipping a packaged desktop app, migrate profile secrets from browser storage (`sessionStorage`/`localStorage`) to Tauri Store/keyring-backed secure storage, tighten the CSP as needed, and add proper signing/notarization and app icons. Packaging, secure storage migration, and verifying Web Notifications permission/rendering inside a packaged Tauri webview (plus true background checks) are deferred, not done here.

## License and credits

Released under the [MIT License](LICENSE) — Copyright (c) 2026 VIBE TECHNOLOGIES, LLC. OpenCode Desktop is an unofficial desktop client inspired by the OpenCode mobile interface (`dzianisv/opencode-mobile`) and built from the separate specification in [`docs/phase-1-spec.md`](docs/phase-1-spec.md).
