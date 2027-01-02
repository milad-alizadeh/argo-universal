# Codex Desktop browser and computer use: reverse-engineered architecture

Researched 2026-12-10. Goal: document exactly how OpenAI's shipped Codex Desktop app (`ChatGPT.app`) implements browser automation (in-app browser and user's Chrome) and macOS desktop computer use ("Sky"), so Argo can adopt the effective patterns across every ACP Agent.

## Sources

All findings below come from read-only inspection of the shipped macOS arm64 bundle installed on the local Server Device: `ChatGPT.app` version `26.1103.31037` (build `25241`, `CFBundleIdentifier: com.openai.codex`, `LSMinimumSystemVersion: 13.0`, custom `"owl"` Electron runtime) and its embedded `Codex Computer Use.app` version `26.1102.1001824` (build `1001824`, `CFBundleIdentifier: com.openai.sky.CUAService`, `LSMinimumSystemVersion: 14.4`). Paths under `Resources/` are relative to `/Applications/ChatGPT.app/Contents/Resources/`. See Section 5 for the three uninspected or inferred areas.

| # | Artifact | Version / Size | Used for |
| --- | --- | --- | --- |
| S1 | `/Applications/ChatGPT.app/Contents/Info.plist`, `Resources/owl-electron-app.json` | `26.1103.31037` (`25241`), runtime `owl` | Bundle metadata, Electron fork identifier |
| S2 | `Resources/app.asar` (`.vite/build/early-bootstrap-747-42e8ff106714a2dd.js`, `early-bootstrap-339-c6ef14271936603a.js`, `browser-page-preload.js`, `mcp-annotation-runtime.js`, `preload.js`, `webview/assets/async/182735.e33af7cdca.js`) | 761.3 MB asar | Electron IAB `<webview>` & `webContents.debugger` server, Ed25519 access pipe, preload overlays, WebCodecs PiP decoding |
| S3 | `Resources/cua_node/bin/node`, `Resources/cua_node/bin/node_repl`, `Resources/cua_node/lib/node_modules/.package-map.json` | Node `v24.22.1`; `node_repl` 20.8 MB Rust Mach-O (`rmcp 3.5.1`) | Three-process REPL supervisor, embedded `kernel.js` & `trusted-worker.js`, Meriyah VM, elicitation & TOML persistence, pre-installed libraries |
| S4 | `Resources/plugins/openai-bundled/plugins/unified-computer-use/.mcp.json` and `.codex-plugin/plugin.json` | `26.1103.31037` | MCP server configuration stub (`cua_repl`), enabled tools, `output_token_limit` |
| S5 | `Resources/cua_node/lib/node_modules/@oai/cua-repl/` (`bin/cua-repl.mjs`, `dist/lib/js/oai_js_cua_repl/src/{environment,launch,instructions}.js`, `instructions/`) | `@oai/cua-repl@0.1.3` | REPL launcher, trusted service map, progressive-disclosure system instructions |
| S6 | `Resources/cua_node/lib/node_modules/@oai/cua/` (`dist/lib/js/oai_js_cua/src/tinysky_alt/{bind_tab,bind_mac_app,create_bootstrap_emitter,create_tinysky_alt,globals}.js`, `core/screenshot_bytes.js`) | `@oai/cua@0.2.6` | Unified `Target` API (`globalThis.cua`), doc bootstrap emitter, screenshot byte transport |
| S7 | `Resources/cua_node/lib/node_modules/@oai/browser-desktop/` (`scripts/{browser-service.mjs,browser-client.mjs,browser-accessibility.wasm.br,zxing_reader.wasm}`, `environment-docs/codex-app/*.md`) | `@oai/browser-desktop@0.1.1`; `browser-service.mjs` 2.13 MB; AX WASM 4.08 MB `.br`; ZXing WASM 1.07 MB | Unified backend Unix-socket JSON-RPC 2.0 protocol, direct CDP driver, Rust/WASM AX differ, Playwright selector injection, `browserAuth`, WebMCP, turn cleanup |
| S8 | `Resources/plugins/openai-bundled/plugins/chrome/extension-host/macos/arm64/ChatGPT for Chrome` | 1.06 MB Rust Mach-O (`extension_host`) | Chrome Native Messaging host, Unix-socket multiplexer, peer signature checks, side-panel `codex app-server` proxy |
| S9 | `~/Library/Application Support/Chromium/NativeMessagingHosts/com.openai.codexextension.json`, `~/.codex/chrome-native-hosts-v2.json`, `~/.codex/{browser,computer-use}/` | Local runtime state | Chrome/Edge extension IDs, native host path, config/session TOML layout |
| S10 | `Resources/cua_node/lib/node_modules/@oai/sky/` (`dist/project/cua/sky_js/src/{service.js,targets/mac/*.js}`, `docs/*.md`) | `@oai/sky@0.7.17` | Multi-platform desktop API split (`window`, `window2`, `full-desktop`, `windows_desktop`), macOS IPC client, policy & elicitation wrapper |
| S11 | `Resources/cua_node/lib/node_modules/@oai/sky/Codex Computer Use.app/` (`Contents/MacOS/SkyComputerUseService`, `Contents/Resources/**/AppInstructions/*.md`, `Contents/SharedSupport/{CUALockScreenGuardian.app,Codex Computer Use Installer.app,SkyComputerUseClient.app}`) | `26.1102.1001824`; `SkyComputerUseService` 21.6 MB Swift Mach-O; `CUALockScreenGuardian` 21.3 MB | Background macOS capture, bulk AX wrappers, `CGEventPostToPid`, focus-steal prevention, forbidden/elevated app lists, remote PiP host, lock-screen guardian |
| S12 | `Resources/native/{sky.node,browser-use-peer-authorization.node,input-monitoring-permission.node,hid-topology-watcher.node,bare-modifier-monitor}` | `sky.node` 1.38 MB; peer auth 105 KB | Electron Remote-Hosted PiP receiver (`CAContext`), `LOCAL_PEERTOKEN` + `SecCodeCopyGuestWithAttributes` code-signature verification, global hotkey helper |
| S13 | `Resources/plugins/openai-bundled/plugins/codex-app-tools/server.mjs` | 1.38 MB | Thin stdio MCP proxy to `/tmp/codex-app-tools/<uuid>.sock` (52 dynamic desktop tools) |

## Short answer

- **One 2-tool JS REPL replaces dozens of discrete MCP tools.** Codex exposes `js`, `js_reset`, and a hidden `turn_ended` hook through `node_repl`, split across a Rust MCP supervisor, a sandboxed untrusted JS VM kernel, and an unsandboxed trusted Node service worker (`browser` + `sky`). Batching multi-step UI interactions plus a trailing diffed accessibility snapshot into one `js` call saves round-trips and keeps the tool catalog tiny [S3 `node_repl`; S4 `.mcp.json`; S5 `environment.js`; S6 `create_tinysky_alt.js`].
- **One Unix-socket JSON-RPC 2.0 backend contract drives every browser target.** Both the Electron In-App Browser (`<webview>` + `webContents.debugger.sendCommand`) and the user's Chrome (`ChatGPT for Chrome` Native Messaging host -> Chrome extension) expose `/tmp/codex-browser-use/<uuid>.sock` with 4-byte length-prefixed JSON-RPC 2.0 [S2 `early-bootstrap-747`; S7 `browser-service.mjs`; S8 `ChatGPT for Chrome`].
- **Browser automation does not run Playwright as a driver.** `browser-service.mjs` has zero `playwright` imports: it drives 122 CDP commands directly, feeds `Page.getFrameTree` + `DOMSnapshot.captureSnapshot` + `Accessibility.getFullAXTree` into a 4 MB Brotli Rust/WASM AX differ (`browser-accessibility.wasm.br`), injects Playwright's selector engine over cached CDP expressions with a read-only DOM sandbox for `evaluate()`, captures JPEG q80 screenshots, and isolates credentials out-of-band via `browserAuth` + `zxing_reader.wasm` [S7 `browser-service.mjs`].
- **macOS computer use ("Sky") automates apps in the background without virtual displays or focus stealing.** `SkyComputerUseService` (Swift, Accessibility + Screen Recording only) captures occluded windows via ScreenCaptureKit and `WindowServerSPI`, bulk-reads AX trees via `AccessibilitySPI.copyHierarchy`, performs AX actions first, and falls back to `CGEventPostToPid` with synthetic focus spoofing (`SyntheticAppFocusEnforcer`) and `CGEventTap` focus-steal suppression (`SystemFocusStealPreventer`) [S11 `SkyComputerUseService`].
- **Electron-bound security gates block standalone Codex CLI runs.** An ephemeral Ed25519 access pipe (`/tmp/codex-app-tools/<uuid>.sock`) and `LOCAL_PEERTOKEN` code-signature checks (Apple Team ID `2DC432GLL2`) restrict browser sockets to processes spawned by `ChatGPT.app` [S2 `early-bootstrap-747`; S7 `browser-service.mjs`; S8 `ChatGPT for Chrome`; S12 `browser-use-peer-authorization.node`].

```mermaid
---
title: Codex Desktop Browser and Computer Use Architecture
---
flowchart TD
  Model[Agent Model] -->|MCP js / js_reset / turn_ended| Supervisor[node_repl Rust Supervisor]
  Supervisor -->|JSONL stdio sandboxed| Kernel[Untrusted JS Kernel VM]
  Kernel -->|nodeRepl.rpc| Supervisor
  Supervisor -->|JSONL stdio unsandboxed| Worker[Trusted Worker Node]
  Worker -->|4-byte LE JSON-RPC 2.0| AccessPipe[codex-app-tools sock Ed25519 Access Gate]
  Worker -->|4-byte LE JSON-RPC 2.0| IAB[ChatGPT.app Electron IAB webview + webContents.debugger]
  Worker -->|4-byte LE JSON-RPC 2.0| NativeHost[ChatGPT for Chrome Rust Native Host]
  NativeHost -->|Native Messaging stdio| Ext[Chrome Extension chrome.debugger]
  Worker -->|4-byte LE JSON-RPC 2.0| Sky[SkyComputerUseService Swift Daemon]
  Sky -->|AX + CGEventPostToPid + SCK/SkyLight| Apps[macOS Apps in Background]
  Sky -->|XPC + CAContext| PiP[ChatGPT.app sky.node Remote PiP]
  Sky -->|XPC Mach| Guardian[CUALockScreenGuardian + AuthPlugin]

  class Kernel warning
  class Worker info
  class IAB success
  class NativeHost success
  class Sky success
```

---

## 1. Unified MCP and split-privilege JS REPL (`unified-computer-use`, `@oai/cua-repl`, `node_repl`)

### MCP surface

`unified-computer-use/.mcp.json` declares a disabled `cua_repl` stub (`"command": "node", "args": [], "enabled": false`) whose launch command and environment are rewritten at runtime by `ChatGPT.app` to run `cua_node/bin/node_repl` (the standalone CLI wrapper `@oai/cua-repl/bin/cua-repl.mjs` -> `launch.js` launches the same `node_repl` binary, built on `rmcp 3.5.1`) [S2 `early-bootstrap-747`; S3 `node_repl`; S4 `.mcp.json`; S5 `bin/cua-repl.mjs`, `src/launch.js`]. Only three tools are listed in `enabled_tools` [S4 `.mcp.json`]:

| Tool | Model-visible | Parameters / limits | Role | Source |
| --- | --- | --- | --- | --- |
| `js` | Yes | `{ code?, title?, timeout_ms?: 30000, completion_summary? }`; `output_token_limit: 25000` | Runs one persistent JS cell in the untrusted VM. Passing `completion_summary` alone closes out the CUA portion with a 3-6 word headline. | [S3 `node_repl`; S4 `.mcp.json`; S5 `instructions/completion-summary.md`] |
| `js_reset` | Yes | `{}` | Kills and respawns the untrusted JS kernel while keeping open browser tabs and desktop apps alive. | [S3 `node_repl`; S5 `instructions/reset.md`] |
| `turn_ended` | Hidden (hook) | `{ hook_event_name, session_id, turn_id }` | Invoked automatically by Codex `Stop`, `Interrupt`, and `SubagentStop` hooks; deduplicated per `(session_id, turn_id)`. | [S3 `node_repl`; S4 `.mcp.json`] |

A fourth tool (`js_add_node_module_dir`) is implemented in `node_repl` but omitted from `enabled_tools` [S3 `node_repl`; S4 `.mcp.json`].

### Three-process security split

`node_repl` isolates model-authored JavaScript from OS sockets, approval configs, and MCP elicitations across three OS processes [S3 `node_repl`; S5 `src/environment.js`]:

1. **Rust Supervisor (`cua_node/bin/node_repl`)**:
   - Owns the MCP stdio transport (`rmcp 3.5.1`), optional sandboxed launch of the kernel via `CODEX_CLI_PATH` (unless `--disable-sandbox`), execution queuing, and timeout enforcement with `suspend_timeout` / `resume_timeout` while waiting on user approvals or audio capture [S3 `node_repl`].
   - Intercepts MCP elicitations and persists approval decisions into TOML files under `~/.codex/{browser,computer-use}/` [S3 `node_repl`; S9].
   - Proxies Unix-socket connections (`nativePipe`), LaunchServices opens (`/usr/bin/open`), and authenticated HTTP `fetch` on behalf of the trusted worker [S3 `node_repl`].
2. **Untrusted JS Kernel (`kernel.js`, embedded in `node_repl`, launched with `node --experimental-vm-modules`)**:
   - Evaluates each `js` cell as an ESM `vm.SourceTextModule` inside `vm.createContext({}, { codeGeneration: { strings: false, wasm: false } })` [S3 `node_repl`].
   - Parses cells with bundled **Meriyah 7.0.0** to capture top-level `let`/`const`/`function`/`class` bindings and re-export them into the next cell via a `"@prev"` `vm.SyntheticModule`, with partial-failure recovery (`__codexInternalMarkCommittedBindings`) so bindings committed before a thrown error survive [S3 `node_repl`].
   - Blocks `process` / `node:process` and static top-level `import` statements [S3 `node_repl`].
   - Runs `NODE_REPL_JS_BANNER` (`await import("@oai/cua/tinyskyAlt")`, from `instructions/banner.js`) on startup, installing `globalThis.cua` and `globalThis.agent` [S5 `instructions/banner.js`, `src/environment.js`; S6 `src/tinysky_alt/globals.js`].
   - Exposes only a frozen `nodeRepl` bridge: `{ cwd, homeDir, tmpDir, env, requestMeta, write, emitImage, emitAudio?, rpc }` — zero direct socket, filesystem config, or elicitation access [S3 `node_repl`].
3. **Trusted Worker (`trusted-worker.js`, embedded in `node_repl`, unsandboxed Node)**:
   - Confines ESM imports to `NODE_REPL_TRUSTED_CODE_PATHS` via Node's `module.registerHooks` [S3 `node_repl`].
   - Loads service handlers from `NODE_REPL_TRUSTED_SERVICES`: `{"browser": "@oai/browser-desktop/service", "sky": "@oai/sky/service"}` [S5 `src/environment.js`].
   - Receives privileged supervisor APIs: `nodeRepl.{config, createElicitation, nativePipe, launchServices, fetch, setResponseMeta, emitContentItem, addAfterSubmittedCodeHook, addTurnEndedHandler, withSuspendedTimeout, privateKeys, telemetry}` [S3 `node_repl`].

### Unified `Target` abstraction and progressive disclosure

`@oai/cua` (`tinysky_alt`) wraps both browser tabs (`bind_tab.js`) and macOS apps (`bind_mac_app.js`) behind the same `Target` method set: `getAXState`, `getScreenshot`, `getAXStateAndScreenshot`, `click`, `drag`, `scroll`, `paste`, `pressKey`, `selectText`, `setValue`, `typeText`, and `performSecondaryAction` [S6 `src/tinysky_alt/bind_tab.js`, `bind_mac_app.js`].

- **Progressive doc emission**: `@oai/cua-repl/instructions/` instructs the model that its first `js` call must execute a single entry point (`cua.getState()`, `cua.getTab(...)`, `cua.createBrowserTab(...)`, `cua.getBrowser(...)`, or `cua.getApp(...)`). On first use, `create_bootstrap_emitter.js` dynamically emits full runtime documentation (`cua.core`, `cua.browser.<id>`, `cua.state`) into the tool output and tracks what was already emitted; `cua.rewriteDocumentation()` re-emits it after context compaction [S5 `instructions/macos/browser.md`, `description.md`; S6 `src/tinysky_alt/create_bootstrap_emitter.js`, `create_tinysky_alt.js`].
- **Wait discipline and confirmation tiers**: Prompt instructions forbid manual `setTimeout` sleeps (the runtime waits internally ~1 s, and up to 5 s on loading spinners), forbid `osascript`/AppleScript escape hatches, default to diffed AX snapshots (`disableDiffing: true` only when needed), and specify a 4-tier confirmation policy (`environment-docs/codex-app/confirmations.md`: handoff-only, always-confirm, pre-approvable, no-confirm) [S5 `instructions/macos/{browser,computer,output}.md`; S7 `environment-docs/codex-app/confirmations.md`].
- **Images and bundled Node libraries**: `nodeRepl.emitImage(bytes | fileUrl | dataUrl)` encodes images into MCP `ImageContent` with `_meta: { "codex/imageDetail": "original" }` [S3 `node_repl`; S6 `src/core/screenshot_bytes.js`]. Although `cua_node/lib/node_modules/.package-map.json` includes `playwright`, `playwright-core`, `sharp`, `pixelmatch`, `pngjs`, and `jpeg-js`, none of `@oai/cua`, `@oai/browser-desktop`, or `@oai/sky` imports `sharp`, `pixelmatch`, or `playwright` — they are pre-installed for ad-hoc dynamic `await import(...)` inside model JS scripts [S3 `.package-map.json`; S6; S7 `browser-service.mjs`; S10].

---

## 2. Browser automation (`@oai/browser-desktop`, Electron IAB, and `ChatGPT for Chrome`)

### Unified backend wire protocol

Every browser target — Electron In-App Browser (`type: "iab"`), Chrome/Chromium extension (`type: "extension"`), standalone CDP (`type: "cdp"`), and MCP Apps (`type: "mcpapps"`) — implements one local IPC contract [S2 `early-bootstrap-747`; S7 `scripts/browser-service.mjs`; S8 `ChatGPT for Chrome`]:

- **Transport**: Unix domain sockets under `/tmp/codex-browser-use/<uuid>.sock` on macOS/Linux (named pipes `\\.\pipe\codex-browser-use*` on Windows) [S7 `scripts/browser-service.mjs`].
- **Framing**: 4-byte host-endian `uint32` byte-length prefix + UTF-8 **JSON-RPC 2.0** payload (8 MiB max incoming frame) [S7 `scripts/browser-service.mjs`; S8 `ChatGPT for Chrome`].
- **Discovery**: `browser-service.mjs` enumerates `/tmp/codex-browser-use/*.sock` and sends `getInfo` (5 s timeout). Each backend responds with `{ type, family, discoveryScope, capabilities, metadata }` [S7 `scripts/browser-service.mjs`]:
  - `iab` sets `discoveryScope: "session"` and is filtered strictly to `metadata.codexSessionId` [S2 `early-bootstrap-747`; S7 `scripts/browser-service.mjs`].
  - `extension` sets `discoveryScope: "global"` and returns `metadata.extensionInstanceId`; `browser-service.mjs` reads Chrome's `Local Extension Settings/<extensionId>` LevelDB via `classic-level` to match the instance ID to a human-readable Chrome profile name [S7 `scripts/browser-service.mjs`].
- **Backend JSON-RPC methods**: `ping`, `getInfo`, `attach`, `detach`, `attachTarget`, `detachTarget`, `executeCdp`, `executeCdpWithCachedExpression`, `getTabs`, `getCommittedTabUrl`, `getUserTabs`, `getTabContext`, `getUserHistory`, `claimUserTab`, `createTab`, `focusTab`, `markTab` (`deliverable` | `handoff`), `nameSession`, `followSessionTab`, `allowDownload`, `setBlobDownloadOrigin`, `executeTabRead`, `executeUnhandledCommand` (IAB visibility/viewport), `moveMouse`, and `turnEnded` [S7 `scripts/browser-service.mjs`].
- **Server-pushed notifications**: `onCDPEvent`, `onCDPDetach`, `onPageEvent`, and `onDownloadChange` [S7 `scripts/browser-service.mjs`].

### Target A: In-App Browser (IAB) in `ChatGPT.app`

Inside `app.asar` [S2]:

- Guest pages render inside **`<webview>`** elements (not `BrowserView`; `WebContentsView` is used for the main renderer and hidden downloads) managed by `browser-sidebar-manager` (`Qv`) on the persistent Electron session partition **`persist:codex-browser-app`**, with Owl extensions `permissionHandling: "browser"`, `enableBrowserPolicies: true`, and `owl-webcontents-adoption-lease` for re-attaching tabs across panes [S2 `early-bootstrap-747`, `early-bootstrap-339`, `webview/assets/async/182735.e33af7cdca.js`].
- Electron main (`early-bootstrap-747`, class `OC`) hosts `/tmp/codex-browser-use/<uuid>.sock` and serves `executeCdp` directly through Electron's **`webContents.debugger.sendCommand(...)`** — no Playwright child process and no `--remote-debugging-port` [S2 `early-bootstrap-747`].
- A CDP sanitizer in `early-bootstrap-747` strips sensitive cookies (`__Host-siwc-browser-*`) and headers and blocks `Target.exposeDevToolsProtocol` [S2 `early-bootstrap-747`].
- `browser-page-preload.js` (554 KB) and `mcp-annotation-runtime.js` (516 KB) inject React/Shadow-DOM overlays for element annotations, comment pins, and CSS design drafts, plus the `document.modelContext` WebMCP `toolchange` bridge and `document.oai.annotation`. They do not implement password-field detection or takeover banners [S2 `browser-page-preload.js`, `mcp-annotation-runtime.js`].

### Target B: User's Chrome / Edge (`plugins/chrome`)

- `~/Library/Application Support/Chromium/NativeMessagingHosts/com.openai.codexextension.json` registers host `com.openai.codexextension` pointing to the 1.06 MB Rust binary `ChatGPT for Chrome` (`extension_host`) for Chrome extension `hehggadaopoacecdllhhajmbjkdcmajg` and Edge extension `odlomjlbamekndcpllcnffbgeohgkmjh` [S8 `ChatGPT for Chrome`; S9 `com.openai.codexextension.json`].
- `ChatGPT for Chrome` has two jobs [S8 `ChatGPT for Chrome`; S9 `chrome-native-hosts-v2.json`]:
  1. **Browser-use multiplexer**: Opens `/tmp/codex-browser-use/<uuid>.sock`, verifies connecting clients via macOS peer code-signature checks (`extension_host::peer_authorization`), and multiplexes JSON-RPC 2.0 across Chrome's 4-byte LE stdio Native Messaging pipe to the extension (which drives tabs via `chrome.debugger` and WebExtension tab/history APIs — *inferred*, see Section 5) [S8 `ChatGPT for Chrome`].
  2. **Side-panel proxy**: Reads `~/.codex/chrome-native-hosts-v2.json` and spawns/proxies `codex app-server` over a local loopback WebSocket for the Chrome extension's side panel [S8 `ChatGPT for Chrome`; S9 `chrome-native-hosts-v2.json`].

### Direct CDP page driving (no Playwright driver)

`browser-service.mjs` (2.13 MB) contains zero imports of `playwright` or `playwright-core` and drives **122 CDP commands and events** directly [S7 `scripts/browser-service.mjs`]:

1. **Stateful diffed accessibility tree (`browser-accessibility.wasm.br`)**:
   - Captures `Page.getFrameTree`, `DOMSnapshot.captureSnapshot`, `DOM.getFrameOwner`, and per-frame `Accessibility.getFullAXTree` [S7 `scripts/browser-service.mjs`].
   - Passes them to the 4.08 MB Brotli-compressed WASI Rust/WASM module (`computer_use_browser_wasm_revision_create`, freed via `FinalizationRegistry`), which merges cross-frame DOM geometry and AX semantics and produces **incremental AX diffs** between steps [S7 `scripts/browser-service.mjs`, `scripts/browser-accessibility.wasm.br`].
   - Each interactive element gets a compact integer `elementIndex` mapped to `{ target, frameId, backendDOMNodeId }`, guarded by a `documentKey` staleness check. `disableDiffing: true` emits a full snapshot [S7 `scripts/browser-service.mjs`, `environment-docs/codex-app/accessibility.md`].
2. **Bundled Playwright selector engine and read-only DOM sandbox (`tab.playwright`)**:
   - Injects Playwright's query/locator engine into the page via `executeCdpWithCachedExpression` (cached on the backend by `expressionCacheKey` so payloads are sent once) [S7 `scripts/browser-service.mjs`].
   - `evaluate()` executes inside a read-only DOM proxy (`ReadonlyDocument`, `ReadonlyElement`, etc.) so scripts can inspect layout and computed styles without mutating the page [S7 `scripts/browser-service.mjs`].
3. **Screenshots**: Always JPEG (`quality: 80`). Viewport captures use a `Page.startScreencast` fast path (2 s timeout) and fall back to `Page.captureScreenshot` [S7 `scripts/browser-service.mjs`].
4. **File uploads**: Intercepts pickers with `Page.setInterceptFileChooserDialog` and attaches files via `DOM.setFileInputFiles` [S7 `scripts/browser-service.mjs`, `environment-docs/codex-app/file-uploads.md`].
5. **Zero-knowledge credential entry (`browserAuth` + `zxing_reader.wasm`)**:
   - The model supplies field selectors and a canonical `origin`; `browser-service.mjs` verifies frame/origin integrity and visible unique inputs, suppresses raw CDP recording, collects credentials out-of-band via MCP elicitation or `BROWSER_AUTH_BROKER_SOCKET_PATH`, fills via CDP, and returns only a status enum [S7 `scripts/browser-service.mjs`, `environment-docs/codex-app/capabilities/tab/browserAuth.md`].
   - When `qr_code: true`, the 1.07 MB `zxing_reader.wasm` decodes login QR codes locally from screenshots and forwards the payload to the auth broker without exposing it to the model [S7 `scripts/browser-service.mjs`, `scripts/zxing_reader.wasm`].
6. **WebMCP**: Probes `document.modelContext.getTools()`, gated by `webmcp_enabled` and per-origin allowlists [S7 `scripts/browser-service.mjs`, `environment-docs/codex-app/webmcp.md`].
7. **Turn-end cleanup**: On `turn_ended`, closes unmarked ephemeral agent tabs, releases claimed user Chrome tabs without closing them, restores clipboards, and keeps tabs marked `markDeliverable()` or `markHandoff()` [S7 `scripts/browser-service.mjs`, `environment-docs/codex-app/tab-cleanup-{iab,chrome}.md`].

---

## 3. Security gates, peer authorization, and consent storage

### Why external Codex CLI processes fail

Running `cua_repl` outside `ChatGPT.app` fails with `"The browser access host is unavailable"` because three checks bind browser sockets to the desktop app [S2 `early-bootstrap-747`; S7 `scripts/browser-service.mjs`; S8 `ChatGPT for Chrome`; S12 `browser-use-peer-authorization.node`]:

1. **Ephemeral Ed25519 access pipe (`/tmp/codex-app-tools/<uuid>.sock`)**: At startup, Electron generates an ephemeral Ed25519 keypair and passes `BROWSER_USE_ACCESS_PIPE_PATH`, `BROWSER_USE_ACCESS_VERIFYING_IDENTITY` (base64 SPKI public key), and `BROWSER_USE_ACCESS_EXECUTOR_ID` only to child processes it launches. `browser-service.mjs` sends `browser/access` with a 32-byte random nonce once per `(sessionId, turnId)` and verifies the Ed25519 signature over `{"domain":"codex.browserAccess.v1",request,allowed:true}` [S2 `early-bootstrap-747`; S7 `scripts/browser-service.mjs`].
2. **macOS peer code-signature authorization**: Both Electron (`browser-use-peer-authorization.node`) and `ChatGPT for Chrome` (`extension_host::peer_authorization`) call `getsockopt(fd, LOCAL_PEERTOKEN)` -> `audit_token_to_pid` -> `proc_pidinfo` (walking parent and grandparent PIDs) -> `SecCodeCopyGuestWithAttributes` / `SecCodeCopySigningInformation` to verify Apple Team ID `2DC432GLL2` (OpenAI) and allowlisted browser Team IDs (e.g. `EQHXZ8M8AV` for Google Chrome) [S8 `ChatGPT for Chrome`; S12 `browser-use-peer-authorization.node`].
3. **Config and consent precedence**: Global `~/.codex/browser/config.toml` and per-session `~/.codex/browser/sessions/<uuid>.toml` store allow/deny lists under `[origins]`, `[full_cdp]`, `[downloads]`, `[uploads]`, `[webmcp]`, and `[siwc]` (never cookies or secrets). Evaluation order: enterprise requirements -> global/session deny -> Guardian auto-review cache -> global/session allow -> MCP `createElicitation` [S3 `node_repl`; S7 `scripts/browser-service.mjs`; S9 `~/.codex/browser/`].

`plugins/codex-app-tools/server.mjs` is a separate thin stdio MCP proxy to `/tmp/codex-app-tools/<uuid>.sock` that exposes 52 dynamic desktop app tools (threads, projects, worktrees, artifacts, settings, automations) [S13 `codex-app-tools/server.mjs`].

---

## 4. macOS desktop computer use ("Sky": `@oai/sky` + `SkyComputerUseService`)

### Platform API split and IPC

`@oai/sky` exposes four platform client shapes: `window` (macOS, app-scoped `get_app_state`), `window2` (Windows, explicit `Window` objects with opt-in AX), `full-desktop` (Linux X11 desktop/window + AT-SPI), and `windows_desktop` (opt-in Windows full desktop) [S10 `docs/sky-{window,window2,full-desktop}-api.md`, `src/service.js`].

On macOS, `@oai/sky/service` connects to `SkyComputerUseService` (21.6 MB unsandboxed Swift daemon inside `Codex Computer Use.app`, `com.openai.sky.CUAService`, originally built by Software Applications Incorporated — `SAI*` symbols) over `~/Library/Group Containers/2DC432GLL2.com.openai.sky.CUAService/IPC/computeruse.sock` using 4-byte `UInt32LE` length-prefixed JSON-RPC 2.0 (`CodexComputerUseIPC-5`, 8 MiB max, 120 s timeout; cold-started via `ensureService` / LaunchServices) [S10 `src/targets/mac/{client,native-pipe,lazy-client}.js`; S11 `SkyComputerUseService`]. `SkyComputerUseClient.app` connects over Mach XPC (`SAIComputerUseIPCXPCProtocol`). The bundled `SwiftProtobuf` framework is used only for Statsig analytics, not IPC [S11 `SkyComputerUseService`].

### Background automation without virtual displays or focus stealing

`SkyComputerUseService` contains **no `CGVirtualDisplay`** symbols. Instead, it drives background macOS windows directly while the person keeps working [S11 `SkyComputerUseService`]:

1. **Off-focus window capture**: Captures any window by `CGWindowID` via **ScreenCaptureKit** (`SCShareableContent`, `SCContentFilter`, `SCStream`, `SCScreenshotManager`) and private SkyLight SPI wrapped by `SystemSoftware.WindowServerSPI.captureWindowImagesInRect(_:options:rect:connection:)`. Returns local `file://` PNG screenshots read by `screenshot_bytes.js` [S6 `src/core/screenshot_bytes.js`; S10 `src/targets/mac/get_app_state.js`; S11 `SkyComputerUseService`].
2. **Bulk accessibility tree + diffing**: Reads AX hierarchies via public `AXUIElement*` plus private HIServices SPIs loaded dynamically via `dlopen`/`dlsym` behind `SystemSoftware.AccessibilitySPI.getWindowID`, `getActualPID`, and `copyHierarchy` (consistent with private `_AXUIElementGetWindow` and `_AXUIElementCopyHierarchy`, though the raw obfuscated C names were not decoded; see Section 5). Enables `AXEnhancedUserInterface` and `AXManualAccessibility` for Electron and Chromium apps. First access to certain apps prepends bundled `AppInstructions/*.md` (`AppleMusic.md`, `Clock.md`, `Notion.md`, `Numbers.md`, `Slack.md`, `Spotify.md`, `iPhone Mirroring.md`) [S11 `SkyComputerUseService`, `AppInstructions/*.md`].
3. **AX-first actions, then direct-to-PID input**: Prefers `AXUIElementPerformAction` and `AXUIElementSetAttributeValue` (`set_value`, `select_text`, `perform_secondary_action`). When pointer or keyboard events are needed, it writes window-local coordinates via `SystemSoftware.WindowServerSPI.setWindowLocation(_:location:)` and posts events directly to the target PID via **`CGEventPostToPid`** — never warping the person's cursor [S10 `src/targets/mac/*.js`; S11 `SkyComputerUseService`].
4. **Synthetic focus spoofing and steal prevention**:
   - `SyntheticAppFocusEnforcer` injects synthetic CPS activation and key-focus notifications (`notifyAppActivated`, `notifyWindowKeyFocusReturned`) into the target process so it accepts key events while inactive [S11 `SkyComputerUseService`].
   - `SystemFocusStealPreventer` installs `CGEventTap`s (`activationEventTap`, `systemProcessNotificationTap`, `viewBridgeKeyboardTap`) suppressing `kCPSNotifyNewFront`, `kCPSNotifyKeyFocusTaken`, and `ViewBridgeAuxiliary` steals and menu dismissals [S11 `SkyComputerUseService`].
5. **Clipboard-preserving paste**: Writes text/Markdown/HTML via `WebViewPasteboardProvider`, triggers paste, and restores the prior pasteboard contents [S11 `SkyComputerUseService`].

### Permissions, app policy, live PiP, and lock-screen guardian

- **macOS TCC permissions**: Core Computer Use requires only **Accessibility** (`AXIsProcessTrusted`) and **Screen Recording** (`CGPreflightScreenCaptureAccess`). Input Monitoring (`input-monitoring-permission.node`) is used only by ChatGPT's global modifier hotkey helper (`bare-modifier-monitor`), not Sky [S11 `SkyComputerUseService`; S12 `input-monitoring-permission.node`, `bare-modifier-monitor`].
- **App restrictions (hardcoded in `SkyComputerUseService` `isForbiddenComputerUseTarget`)** [S11 `SkyComputerUseService`]:
  - **Forbidden (21)**: 11 terminals (`Terminal`, `iTerm2`, `Alacritty`, `Warp`, `Kitty`, `Hyper`, `WezTerm`, `Tabby`, `Ghostty`, `Rio`, `Wave`), 5 Codex bundle IDs, and 5 ChatGPT bundle IDs.
  - **Hard-blocked system security (3)**: `UserNotificationCenter`, `LocalAuthenticationRemoteService`, `SecurityAgent`.
  - **Elevated risk (11, no persistent `"always"` approval)**: `ScreenContinuity` (iPhone Mirroring), `Keychain Access`, Apple `Passwords`, `1Password`, `Bitwarden`, `Dashlane`, `LastPass`, `NordPass`, `Proton Pass`, plus two secondary bundle variants. (`com.apple.systempreferences` is not forbidden.)
- **Anti-TOCTOU approval flow**: Every macOS Sky call runs `withComputerUsePolicy` -> `ComputerUseIPCAppPolicyRequest` -> MCP `createElicitation`, then rewrites `args.app` to the resolved canonical `appPath`. Approvals are persisted in `~/.codex/computer-use/sessions/<id>.toml`, `config.toml`, and App Group `ComputerUseAppApprovals.json` [S3 `node_repl`; S10 `src/targets/mac/computer-use-policy.js`; S11 `SkyComputerUseService`].
- **Live Remote-Hosted PiP and takeover**: `SkyComputerUseService` renders a virtual cursor (`ComputerUseCursor`) and streams live window frames over XPC (`com.openai.codex.remote-hosted-pip.bootstrap`) using `CAContext` (`contextWithCGSConnection`) to ChatGPT.app's `sky.node`. Electron forwards frames over `codex_desktop:remote-hosted-pip-video-frame` to `preload.js`, which decodes via WebCodecs `VideoDecoder` (`optimizeForLatency: true`) [S2 `early-bootstrap-747`, `preload.js`; S11 `SkyComputerUseService`; S12 `sky.node`]. `ComputerUseUserInteractionMonitor` aborts active runs with `userStoppedSession` (`-10012`) or `userIntervened` (`-10016`) [S10 `src/targets/mac/errors.js`; S11 `SkyComputerUseService`].
- **Locked-screen unlock (`CUALockScreenGuardian.app` + `CodexComputerUseAuthorizationPlugin.bundle`)**: Optional SecurityAgent AuthorizationPlugin on `system.login.screensaver` authenticates `SkyComputerUseService` over `/tmp/com.openai.sky.CUAService/LockScreenLoginAuthorization.sock`. `CUALockScreenGuardian` covers the monitor with a privacy curtain ("ChatGPT is Using Your Mac"), ignores Sky's PID while watching physical HID input, and fail-safe re-locks on physical input, turn end, or service crash [S11 `CUALockScreenGuardian`].

---

## 5. Unknowns and limits

- **Chrome extension internals**: The Chrome Web Store extension CRX (`hehggadaopoacecdllhhajmbjkdcmajg`, Edge `odlomjlbamekndcpllcnffbgeohgkmjh`) was not unpacked on this Mac; its internal use of `chrome.debugger` and WebExtension tab/history APIs, plus its exact tab-group and attach/re-attach edge cases, are inferred from `browser-service.mjs` RPC methods, CDP detach errors, and `ChatGPT for Chrome` framing rather than directly read.
- **macOS abort hotkey**: Windows uses an explicit `Escape` monitor and overlay banner; whether macOS `ComputerUseUserInteractionMonitor::monitoringLoop` also binds `Escape` globally or relies on PiP/status-item controls and direct input was not verified from static symbols alone.
- **Private SkyLight/HIServices symbol names**: `SkyComputerUseService` obfuscates the raw C symbol strings passed to `dlsym` inside its Swift wrappers (`WindowServerSPI`, `AccessibilitySPI`, `ApplicationRegistrySPI`). Replicating background focus spoofing without private SPIs requires testing which macOS apps accept `CGEventPostToPid` + public `AXUIElement` actions cleanly.

---

## 6. Implications and blueprint for Argo

Argo already owns the local Server (Supervisor + Engine), the desktop Electron App, an authenticated App-to-Server Connection, Inspector tabs (including the Simulator streaming and input-takeover model), and the Argo MCP server (`operation_list` / `operation_run`). Adopting Codex's architecture lets **every** ACP Agent in Argo (Claude, Codex, Cursor, Grok, pi) share the same browser and macOS automation capabilities without locking them to one vendor's Electron build:

| Capability | What Codex does | Recommended Argo design |
| --- | --- | --- |
| **Browser backend abstraction** | Single Unix-socket JSON-RPC 2.0 contract (`getInfo`, `executeCdp`, `getTabs`, `claimUserTab`, `markTab`, `turnEnded`) shared by Electron IAB and Chrome extension | Define one Engine-side browser backend interface spoken by both (a) Argo's Session browser (Server-managed Chromium or desktop App `<webview>`/`WebContentsView` via `webContents.debugger.sendCommand` on a per-Session partition) and (b) an Argo Chrome Extension (`chrome.debugger`) + Native Messaging helper over a Server Unix socket. |
| **Page inspection & acting** | Direct CDP + stateful diffed AX tree (`DOMSnapshot` + `Accessibility.getFullAXTree` in WASM) + cached Playwright selector engine + read-only `evaluate()` + JPEG q80 `startScreencast` | Drive every backend via direct CDP with stateful AX diffing and short integer refs (`disableDiffing: true` fallback), JPEG q80 screenshots, and live Inspector streaming (`Page.startScreencast`). Avoid giving untrusted pages raw Playwright runtime control. |
| **Credentials & takeover** | `browserAuth` out-of-band fill + `markHandoff()` / `markDeliverable()` + `turn_ended` tab cleanup | Keep passwords out of Agent context: either let the person take input on the Inspector browser tab (same takeover model as Simulator) or inject credentials out-of-band after an Argo Elicitation / Permission request (without exposing them to the Agent or mixing them with Plugin **Secret** storage). Hook Argo's Turn-end and Session-archive lifecycle to close unmarked ephemeral tabs and release claimed Chrome tabs. |
| **Consent & security** | Per-origin & per-app TOML approvals, canonical `appPath` checks, forbidden-app list (terminals, self, SecurityAgent), elevated-risk list (password managers) | Store per-Session and Server-wide origin/app allowlists in Engine storage using Argo's Permission request flow; enforce canonical `appPath` and Argo's forbidden-app list (Argo desktop App, terminals, `SecurityAgent`, password managers). Do not copy Codex's Team-ID lock — authenticate through Argo's existing App-to-Server Connection and Session Caller scope. |
| **macOS desktop automation** | Swift daemon (`SkyComputerUseService`): ScreenCaptureKit + AX-first + `CGEventPostToPid` + PiP stream (Accessibility + Screen Recording only) | Build a focused Swift macOS helper using ScreenCaptureKit (`SCShareableContent` / `SCStream` by `CGWindowID`), `AXUIElement` tree diffing + AX actions, and `CGEventPostToPid` background input, streaming frames into an Inspector tab. Skip `CUALockScreenGuardian` and private SkyLight focus-spoofing SPIs unless real target apps prove they are required. |
| **Tooling & batching** | 2-tool sandboxed JS REPL (`js` / `js_reset`) so the Agent batches 5 UI actions + 1 diffed AX read per Turn | Start with typed Argo Operations (`browser.*` / `computer.*`) on the Argo MCP server per [ADR-0044](../adr/0044-argo-is-driven-through-one-operation-registry-and-the-argo-cli.md) so every Caller (Agent, CLI, App) shares one schema and Permission policy; revisit a batched/scripted VM Operation (the "Code mode" option ADR-0044 deferred) only if multi-step Turn latency proves it necessary. |
