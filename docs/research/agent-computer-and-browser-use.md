# Computer use and browser use for every Agent

Research date 2026-12-10. Question: how Codex desktop gives an agent a browser and a desktop, and how Argo should give the same thing to every Agent it starts over ACP. Sources are the vendor docs, the Chrome and Playwright docs, the Cua docs and README, GitHub issues that quote installed Codex files, and Argo's own tree. Nothing was installed or driven. No ChatGPT.app was opened, no Cua binary was run, and no browser was launched.

## Answer

Codex desktop computer use and browser use stay inside the ChatGPT desktop app. They do not come with Codex when Argo starts it, and they do not exist for Claude, Cursor, Grok or any other ACP Agent. OpenAI's own Browser page says Browser is not available in Codex CLI or the Codex IDE extension. Since the bundled plugin 26.1023, a Codex process the desktop app did not spawn fails with "The browser access host is unavailable", because only that app holds the access pipe. Borrowing Codex's browser from an Argo Session is a dead end.

Argo should serve the new abilities as Operations on the MCP server it already injects, `argo mcp`. A second MCP server is the wrong shape. [ADR-0044](../adr/0044-argo-is-driven-through-one-operation-registry-and-the-argo-cli.md) keeps Agents on two tools, `operation_list` and `operation_run`, so a Permission request stays the gate. [ADR-0053](../adr/0053-core-gives-every-session-argo-instructions.md) keeps `argo mcp` at two tools and names Operation ids in a short instruction. pi ignores the `mcpServers` array Argo sends, so a sibling server would miss it. Playwright's own MCP server always exposes `browser_run_code_unsafe` and `browser_evaluate`, and core tools cannot be turned off. A prompt-injected page would then have a shell that skips Argo's shell policy.

Build three things, in this order.

1. The Agent's own browser. The Server launches Chromium through Playwright, one profile directory per Session, and serves navigate, snapshot, click, type and screenshot as Operations. The Inspector shows the page the way it shows a Simulator. The Agent never types a password. The person signs in on the page and hands control back.
2. The person's Chrome. The same Operations, with a different target. Attach through the Playwright extension, one lease for the Mac, a tab group per Session, and a Permission request for each new site. Do not pass `--remote-debugging-port` at the default Chrome profile. Chrome has ignored that flag since Chrome 136.
3. The Mac desktop. Call Cua Driver for the accessibility tree, a screenshot and background clicks. One lease for the Mac. A Permission request per app. Do not write a ScreenCaptureKit and Accessibility stack, and do not start a macOS VM per Session. Apple allows two macOS guests at a time. Lume is the tool if a VM is ever actually required.

Leave out Codex's native messaging host, its Sky helper, locked-screen unlock, Cua's AGPL perception extension, and Cua Spaces.

```mermaid
flowchart TD
  Agent[Agent]
  Ops[argo mcp]
  Server[Server]
  Own[Session Chromium]
  Chrome[Person Chrome]
  Desk[Cua Driver]
  Inspector[Inspector]
  Agent --> Ops --> Server
  Server --> Own
  Server --> Chrome
  Server --> Desk
  Own --> Inspector
  Chrome --> Inspector
  Desk --> Inspector
  class Own success
  class Chrome warning
  class Desk info
```

## What was read

| Source | Used for |
| --- | --- |
| [Browser](https://learn.chatgpt.com/docs/browser.md) | Built-in browser, Codex Cloud, sign-in, developer mode |
| [Browser extension](https://learn.chatgpt.com/docs/chrome-extension.md) | The person's browser, site prompts, extension permissions |
| [Computer Use](https://learn.chatgpt.com/docs/computer-use.md) | Desktop apps, macOS permissions, Windows foreground, locked use |
| [openai/codex #62143](https://github.com/openai/codex/issues/62143), [#57641](https://github.com/openai/codex/issues/57641), [#59300](https://github.com/openai/codex/issues/59300) | Why the access host is unavailable. Quoted from installed files by reporters, not re-run here |
| [openai/codex #25809](https://github.com/openai/codex/issues/25809), [#46034](https://github.com/openai/codex/issues/46034), [#56362](https://github.com/openai/codex/issues/56362) | Native messaging host name, manifest path, bundled plugin names |
| [Computer use, OpenAI API](https://developers.openai.com/api/docs/guides/tools-computer-use) | A different product from the desktop app |
| [Cua README](https://github.com/trycua/cua/blob/main/README.md) | What Cua ships, licenses, deprecated packages |
| [What is computer use](https://cua.ai/docs/cua-driver/what-is-computer-use.md), [How Cua Driver works](https://cua.ai/docs/cua-driver/concepts/how-cua-driver-works.md), [Drive a browser](https://cua.ai/docs/cua-driver/guides/browsers.md) | Driver API, action ladder, isolated and logged-in browsers |
| [Lume](https://cua.ai/docs/lume.md) | macOS VM limits |
| [Computer use tool](https://platform.claude.com/docs/en/agents-and-tools/tool-use/computer-use-tool) | Claude's pixel toolset, which the client must execute |
| [Get started with Claude in Chrome](https://support.claude.com/en/articles/12012173-get-started-with-claude-in-chrome.md) | Extension, debugger permission, tab groups, 1Password |
| [Playwright MCP](https://playwright.dev/docs/getting-started-mcp), [Capabilities](https://playwright.dev/mcp/capabilities), [README](https://github.com/microsoft/playwright-mcp/blob/main/README.md) | Snapshots, profiles, extension flags, tools that cannot be disabled |
| [Remote debugging changes](https://developer.chrome.com/blog/remote-debugging-port) | Chrome 136 refuses the debugging port on the default profile |
| [DevTools for agents, configuration](https://developer.chrome.com/docs/devtools/agents/get-started/configuration) | `--autoConnect` on Chrome 144 and later |
| [Native messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging) | How an extension talks to a local host |
| [Chrome DevTools Protocol, Page.startScreencast](https://chromedevtools.github.io/devtools-protocol/tot/Page/#method-startScreencast) | Live frames from a page Argo owns |
| [ScreenCaptureKit](https://developer.apple.com/documentation/screencapturekit), [AXUIElement](https://developer.apple.com/documentation/applicationservices/axuielement) | What a from-scratch Mac desktop driver would call |
| Argo: `resource-mcp.ts`, [ADR-0044](../adr/0044-argo-is-driven-through-one-operation-registry-and-the-argo-cli.md), [ADR-0053](../adr/0053-core-gives-every-session-argo-instructions.md), [ADR-0070](../adr/0070-the-simulator-streams-through-idb-companion.md), `packages/contracts/src/operations/metadata.ts`, `packages/engine/src/sessions/operation-call/permission.ts`, [MCP servers for every Agent](mcp-servers-for-every-agent.md) | How a Session receives tools, how a Permission request works, how the Simulator is shown |

## 1. How Codex desktop does it

The product that has browser use and computer use is the ChatGPT desktop app, on macOS and Windows, in ChatGPT Work and Codex. The open Codex repository is where the bug reports land. The browser and computer-use plugins ship inside the app and under `~/.codex/plugins/cache/openai-bundled/`. This research did not find a public interface Argo can call.

### The built-in browser

[Browser](https://learn.chatgpt.com/docs/browser.md) describes a browser that lives in the chat. It has its own profile and its own history. It does not share the person's Chrome tabs, cookies or extensions. The person signs in inside that browser when a site needs an account. Settings, Browser, manages data, downloads, and any profile-import feature the device offers. Downloads go to the system Downloads folder unless the person picks another place.

The person opens it from the chat, with New tab, or with `@Browser`. Computer Use then operates that browser: open pages, click, type, inspect the rendered page, take screenshots, and check the result. In Settings, Browser, Agent permissions, the person sets defaults for browsing, downloads and uploads, and exceptions per site. ChatGPT asks before sensitive actions such as submitting information, buying something, changing permissions or deleting data. It cannot automate file uploads in the built-in browser. A site permission lets it interact with that site. The page's own text stays untrusted.

Developer mode, in the same settings, turns on full Chrome DevTools Protocol access for Computer Use in Chrome and in the built-in browser. The person, or an admin through `browser_use_full_cdp_access = false`, has to allow it. ChatGPT asks again before it uses full CDP on a site. Profiling, console, network, DOM and styles are the stated uses. This is the official CDP hook. It is off until someone turns it on.

Codex Cloud is a third place, and it is not the desktop. A cloud task can have a browser and, when the task allows it, computer use on a cloud computer. `localhost` there is the cloud machine. A Desktop side panel lets the person watch, choose Take over, and later Return control. Playwright tests in that environment are ordinary headless tests, and the docs say they do not use Browser Use or Computer Use.

ChatGPT Work on the web and on mobile has yet another browser, on a cloud computer, with its own cookies. The model does not see a password entered in the secure sign-in form, and the form is not used for training. The other path is Sign in on web page, then I'm done. That password rule is the one Argo should copy. The browser itself stays on the Server's Mac.

The OpenAI API [computer use guide](https://developers.openai.com/api/docs/guides/tools-computer-use) is a fourth thing. The model returns actions, or writes Playwright or PyAutoGUI, and the application runs them in a browser or desktop it owns. Hosted partners include Browserbase, Browser Use, Daytona and E2B. That guide is how an application runs a loop it owns. The ChatGPT app's wiring is the desktop product described above.

### The person's browser

[Browser extension](https://learn.chatgpt.com/docs/chrome-extension.md) is how Codex reaches a logged-in browser. Chrome, Edge, Brave, Opera and Vivaldi all support tab mentions and browser control from the desktop app. Side chat exists in all of those except Opera. Setup is Settings, Computer Use, install the plugin, install the extension from the store, and confirm the row says Manage. The person then mentions `@Chrome` or the other browser name. The extension has to be in the profile that is actually open.

By default ChatGPT asks before each new website, keyed by host. The choices are Allow once, Allow for this site, Allow for all sites, and Decline. Allow and block lists are shared across those browsers. History access is a separate ask, scoped to the request, and has no always-allow. The extension's Chrome permission prompt can include the page debugger, all site data, history, bookmarks, downloads, tab groups, and "Communicate with cooperating native applications". The docs say those permissions make the workflows possible, and ChatGPT still applies its own confirms and lists.

Several issues, written from installed files, describe the local half of that link. The native messaging host name is `com.openai.codexextension`. On macOS the manifest is `~/Library/Application Support/Google/Chrome/NativeMessagingHosts/com.openai.codexextension.json`. The host binary lives under the bundled Chrome plugin cache, and a missing or stale `latest` path leaves the extension unable to see the app. Reporters name the extension id `hehggadaopoacecdllhhajmbjkdcmajg`. Chrome's [native messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging) docs match this shape: a JSON manifest, an allowed extension origin, and a host process spoken to over stdin and stdout. The issues also name bundled plugins `browser`, `chrome`, `computer-use` and `unified-computer-use`, and a Node REPL, `cua_repl`, whose trusted services include `@oai/browser-desktop` and `@oai/sky`. Treat the file layout as a report from installed files. OpenAI has not published it as a spec. It is consistent across machines and dates, and it was not re-checked on this Mac.

That path is also why a raw debugging port is the wrong way to attach. [Since Chrome 136](https://developer.chrome.com/blog/remote-debugging-port), `--remote-debugging-port` and `--remote-debugging-pipe` are ignored on the default user data directory. They work only with a different `--user-data-dir`, which is a different, signed-out profile. Cua's browser guide says the same about Chrome and Edge. Codex uses an extension and a native host because the debugging port cannot see the real profile.

### Computer use on the desktop

[Computer Use](https://learn.chatgpt.com/docs/computer-use.md) lets Work or Codex see and operate Mac or Windows apps. Setup is Settings, Computer use, then Any App. During a task ChatGPT asks before it uses an app. Always allow stores that app for later. On macOS the app needs Screen Recording, to see, and Accessibility, to click and type. On macOS it can work in the background while the person uses another app. On Windows it runs on the active desktop and takes the pointer and the keyboard. The docs suggest a VM when Windows work should leave the person's session free.

The same page says ChatGPT can view screen content, take screenshots, and interact with windows, menus, keyboard input, and clipboard state in the app it was allowed to use. That is the published tool. Screen Recording is how it sees, and a screenshot is the picture it takes. Accessibility is how it clicks and types. The page does not describe an accessibility tree, a coordinate, or the shape of a click. Those details are unpublished. Issue reports mention a `cua.getApp` call for Chrome's native accessibility. That name is a reporter's, and it was not confirmed here.

The feature cannot automate terminal apps or ChatGPT itself, because that would walk around its own policy. It also cannot authenticate as an administrator or click through macOS privacy prompts. File reads, edits and shell commands still follow the task's sandbox and approval settings. Actions in other apps can change state that the review pane will not show until it is saved into the project.

Locked use is a macOS-only extra. After the person enables it, ChatGPT installs an Apple authorization plug-in and can unlock the Mac for a short Computer Use turn, covering every display and relocking if a local key or pointer is used. That is a privilege Argo should not copy.

Windows stores the always-allowed app ids in `$CODEX_HOME/config.toml` under `[computer_use.windows]`. Admins can set `[features].computer_use = false`.

### Why "The browser access host is unavailable" happens

The official page already says the CLI and the IDE extension have no Browser. The issues explain the failure mode people hit when a CLI, an IDE, or another host still tries.

[#62143](https://github.com/openai/codex/issues/62143) and [#57641](https://github.com/openai/codex/issues/57641) quote the installed launcher. Before plugin 26.1023 the worker started as `node cua-repl.mjs` and skipped the access check when `BROWSER_USE_ACCESS_EXECUTOR_ID` was unset. From 26.1023 the launcher is `node --import require-browser-access.mjs cua-repl.mjs`. That preload sets the executor id to an empty string when it is missing, which forces the check. `browser-service.mjs` then does one of four things:

| Executor id | Pipe path and verifying identity | Result |
| --- | --- | --- |
| Absent | Ignored | Check skipped. The old CLI behaviour |
| Set, including empty | Missing | The browser access host is unavailable |
| Set | Present, and the host signs `{domain: "codex.browserAccess.v1", request, allowed: true}` | The desktop app, working |
| Set | Present, and the host refuses | Local browser use is disabled in Work settings |

Only the desktop app's app-server is reported to set `BROWSER_USE_ACCESS_PIPE_PATH` and `BROWSER_USE_ACCESS_VERIFYING_IDENTITY`. A `codex` TUI, `codex exec`, a VS Code session, or another app-server on the same machine, even while the desktop app is running, does not get them. [#59300](https://github.com/openai/codex/issues/59300) records the same throw, from the same missing variables, on Windows, with Desktop on that computer still able to list Chrome tabs. Argo starts Codex over ACP, so it lands in the unavailable row.

Other failures people confuse with this one are a missing native-host manifest, a stale plugin cache whose helper fails the macOS signature check, and a `latest` junction that points nowhere. Those block `@Chrome` inside the desktop app too. The host-unavailable error is specifically the access check, and it is what an Agent outside the desktop app hits.

## 2. Cua, trycua

Cua is an open-source computer-use platform at [trycua/cua](https://github.com/trycua/cua). The README splits it into pieces that are easy to mix up with Codex, because both use the letters CUA. Codex's bundled stack is `@oai/cua-repl` and `@oai/sky`. Cua's is `cua-driver`. They are different programs. One published inspection of ChatGPT.app 26.928.21956 found no `trycua` string in the bundled JavaScript, native apps or license notices. That inspection was not repeated here, so it stays in Unverified.

What Argo would actually use:

| Piece | What it is | Licence, from the README |
| --- | --- | --- |
| Cua Driver | Tools that read and act on the apps of the computer it runs on. MCP, CLI or SDK. No VM required | MIT |
| Lume | macOS and Linux VMs on Apple silicon, through Virtualization.framework. CLI, HTTP on `127.0.0.1:7777`, or MCP | MIT |
| `cua` SDK | Sandboxes on this machine or a machine running `cua-spacesd`. Screenshots, input, shell | MIT for the SDK |
| Cua Spaces | An app that shares computers and desktops with a team, plus Keyvault, teleport and streaming | FSL-1.1-MIT, not MIT |
| `cua-perception` | Optional local model that labels a screenshot | AGPL-3.0-only icon detector. Skip it |

`cuabot`, `cua-agent`, `cua-computer` and `cua-computer-server` are deprecated. The README says `cuabot` has known security issues and should be uninstalled.

### How an agent drives a desktop

[How Cua Driver works](https://cua.ai/docs/cua-driver/concepts/how-cua-driver-works.md) leaves the loop in the Agent and puts the driver under it. `get_window_state` returns one window's accessibility tree and a screenshot together. Each element has an `element_token`. `get_desktop_state` is the whole primary display. Input tools take a target. A window target can be delivered in the background, which does not raise the window or move the real pointer. A desktop target is foreground only.

The action ladder, in order, is an accessibility action such as `AXPerformAction` on macOS, then a pixel click in that window, then the browser tools over CDP, then one foreground retry. The response says whether the effect was confirmed by reading accessibility back. Electron and web content often cannot be confirmed that way. On macOS the capture path is ScreenCaptureKit per window, and the grants belong to `CuaDriver.app`, bundle id `com.trycua.driver`, not to the terminal that launched `cua-driver`. `cua-driver mcp` on macOS proxies to that daemon. That is the right place for the Screen Recording and Accessibility grants, because a new Agent process would otherwise need the grants again.

Sessions share one screen, one keyboard and one focus. Native input is admitted one action at a time. An implicit session ends after five idle minutes, and its element tokens die with it. A second connection that tries to use a live session label is refused with `session_owned_by_other_transport`. Permissions are fixed when the daemon starts. An agent cannot widen them through a tool argument.

### How it drives a browser

[Drive a browser](https://cua.ai/docs/cua-driver/guides/browsers.md) binds a native window, then acts on a tab with `browser_click`, `browser_type` and `browser_navigate`, using refs from a snapshot. Refs die on navigation. `browser_prepare` with `profile.mode` `isolated_new` launches a Chromium profile the driver owns, with extensions and background networking off, and a mock keychain so macOS does not prompt. The profile is deleted when the session ends. `isolated_named` keeps it.

Attaching to a logged-in Chrome, Edge or Brave profile is a separate grant. A tool argument cannot grant it. The driver turns on the browser's own remote-debugging consent, or, on Chrome 144 and later, the auto-connect endpoint. It does not restart or copy the profile. On macOS 27 and later, reading the Chrome profile folder needs Full Disk Access for `CuaDriver.app`, or the daemon refuses. This Mac is on macOS 27, so that grant would be required for Cua's logged-in attach. The grant expires after 30 idle minutes or 8 hours. Ending the session does not turn Chrome's remote debugging back off.

Chrome's own [agent configuration](https://developer.chrome.com/docs/devtools/agents/get-started/configuration) documents the same consent for `chrome-devtools-mcp --autoConnect` on Chrome 144 and later: the person enables remote debugging at `chrome://inspect/#remote-debugging`, and Chrome shows Allow. A manual port still needs a non-default `--user-data-dir`.

### Lume, and why it is not the Session browser

[Lume](https://cua.ai/docs/lume.md) builds a macOS VM from Apple's restore image. The host needs Apple silicon, macOS 13 or later, about 8 GB free, and about 50 GB per guest. Apple's limit is two macOS guests at a time. A VM per Session will not fit a Mac that already runs many Sessions. Lume is the escape hatch for a task that must leave the person's apps alone, and only when someone asks for it.

The agent drives that guest from outside the guest. The README's first loop is `lume run`, then `lume ssh` to run a command. The HTTP API and the MCP server on `127.0.0.1:7777` create, start and stop the VM. They do not click its UI. Clicks inside the guest come from Cua Driver, or from `cua-spacesd` when the image includes it. The SDK README shows `cua sb exec` and `cua sb screenshot` on a local sandbox, and says those images add processes, files, screenshots and input through Cua Driver. A VM is a machine the Agent reaches by SSH or the SDK. The desktop loop inside it is the same driver as on the host.

### How it could plug into Argo

Cua Driver already speaks MCP, which is how Claude Code, Codex and Cursor are told to connect. Argo should not hand that MCP server to the Agent. The Server should start the daemon, or connect to its socket, and call the few tools it needs from inside Operations. The daemon's permission mode and capability manifest are set at launch, which matches Argo owning the policy. Spaces, Keyvault and teleport move signed-in state between machines. That is a second product, under a licence that is not MIT, and Argo does not need it to click a window on the Server's Mac.

## 3. The two modes, and the desktop

### The person's own browser

The person is already signed in. The Agent should click, type and navigate in that Chrome, on the tabs it is allowed to touch.

| Option | What it reuses | What it costs |
| --- | --- | --- |
| Playwright MCP `--extension` | Logged-in tabs, a tab group named with `--session-name`, a color no other client is using, `--background` so the window stays put, a connect token | The extension must be installed. Core tools include code execution if the Agent talks to the server directly. Concurrent clients are the documented shape, and this research did not attach two |
| `chrome-devtools-mcp --autoConnect` | Chrome's own consent dialog, Chrome 144 and later | A debugging consent on the real profile. A large tool list. Same reason not to hand it to the Agent raw |
| Cua `existing_profile` | One daemon that also does the desktop | Full Disk Access on macOS 27, and a TCC identity that is Cua's |
| A new extension and native host, as Codex does | Full control of the protocol | A store listing, a signed host, manifest install, and every bug in the Codex issues. Months of work for a result the Playwright extension already has |

Use the Playwright extension, owned by the Server. The Server is the only MCP client. Sessions borrow tabs through Operations. The extension's debugger permission is the same class of grant Claude in Chrome documents: the [getting started page](https://support.claude.com/en/articles/12012173-get-started-with-claude-in-chrome.md) says the `debugger` permission is what lets Claude click, type and take screenshots, and `tabGroups` is how its tabs stay visually separate. Claude's `nativeMessaging` permission is for Claude Desktop and Claude Code, which is Codex's shape. Argo does not need a host of its own if the Server speaks to the Playwright extension.

Auth and sign-in. The profile is already signed in, which is the point of this mode. The Agent still must not type a password, a one-time code, or into a field the snapshot marks as a password. If a task hits a login, the Operation pauses, the Inspector shows the page, and the person types. Claude's 1Password path, where the password manager fills the field and Claude never sees it, is beta on macOS and is later work. Do not build it first.

Safety. A new host raises a Permission request whose card names the host. The default card is Allow once and Deny. Always allow is stored per Operation and Project, as the Schedule grants are, so turning it on for `browser.navigate` would allow every site. Do not offer it. A remembered site is a list the person edits in Settings, and the Operation checks that list before it asks. `askWhen` in `packages/contracts/src/operations/metadata.ts` only matches a fixed set of param values, so it cannot express "any host not yet allowed". The Operation asks in code, through the same Permission request the registry already raises.

Page text, screenshots and console logs are untrusted, the same warning OpenAI, Anthropic and Playwright all write down. Do not expose cookie read or write, `browser_evaluate`, or `browser_run_code_unsafe` on this target. Playwright's capabilities page says those last two are core tools and cannot be disabled, which is why the Agent must not see the Playwright server. Full CDP stays off, matching Codex developer mode. Console messages and a network list are enough, and even those should be an explicit later Operation.

Concurrency. One Chrome process, and one Playwright client per Session. The README gives each client a tab group, titled with `--session-name`, and a color no other client is using. Sessions can run at the same time, each in its own group. Two Sessions must not type into the same tab. A persistent profile still cannot be launched twice, which is a different mode. An extension connection does not own the browser, so an idle timeout only disconnects. This research did not attach two clients. The documented color rule is the evidence they can.

What the person sees. The real Chrome window, with the Session's tab group in the colour `--session-color` sets, and the same page in an Inspector tab. Frames come from the page, not from a photo of the whole display.

### The browser Argo gives the Agent

This is the default. It is for localhost, for a page under development, and for any site the person would rather not open in their daily profile.

| Option | Fit |
| --- | --- |
| Playwright, launched by the Server, `--user-data-dir` per Session | The one to build. Headless or headed. Isolated cookies. Snapshots with refs, so the Agent names an element |
| Playwright `--isolated` | Memory only. Good for a throwaway, and the README says cookies die when the browser closes. A Session that must stay signed in for an hour wants a directory |
| Cua `isolated_new` | Same idea, and it also avoids the keychain prompt. Pulls the desktop driver in before Argo needs it |
| Codex's built-in browser | Closed, and unavailable to a process Argo spawned |

Launch Chromium with a clean environment. Do not pass `ARGO_TOKEN` or the Session's secrets. Cua's isolated browser uses `--use-mock-keychain` on macOS for the same reason. Store the directory under Argo's data, not in the Checkout, and delete it when the Session is archived. A named profile the person asks to keep is a later switch, off by default.

Playwright's default is headed, and a headless browser it launched closes after an hour without tool calls. For many Sessions the Inspector is the view, and the process should stay headless until someone opens the Inspector or asks to show the window. Headless Chromium can still emit frames. A visible window is a Show window action, not the steady state, or a Mac with a dozen Sessions grows a dozen Chrome windows.

Sign-in is the ChatGPT Work pattern, on a local page. The Agent navigates. A password field pauses the Agent and waits for the person. The person uses the Inspector, or the shown window, and hands control back. There is no timeout that hands it back, which is the Simulator rule in [ADR-0070](../adr/0070-the-simulator-streams-through-idb-companion.md). Cookies stay in that Session's directory until archive. Do not import the person's Chrome profile. Codex offers profile import for its built-in browser. Argo should not, until the person's-Chrome mode exists, because an import copies the daily cookies into a process the Agent can read.

Safety. Localhost and the Checkout's Run open without a Permission request. A new external origin asks once per Session, Allow once, with the host in the card. The Agent's browser is a smaller blast radius than the person's Chrome, and it is still a signed-in session once the person has logged in. Treat it as signed in from the first successful login. No cookie dump, no page JavaScript eval, no Playwright code tool.

Concurrency. One Chromium per Session that has used the browser, each with its own user data directory. Playwright says two clients cannot share one directory. Cap how many of these processes exist on the Mac, and close one that has been idle. The cap number needs a measurement. It is not in the sources.

### The desktop

Full computer use is a third mode. Use it for a Mac app, a menu, or a window outside the browser.

| Option | Fit |
| --- | --- |
| Cua Driver, called by the Server | Reuse. Accessibility first, pixels second, background on macOS, TCC held by one signed app |
| Anthropic's `computer_toolset_20260801` | Seventeen pixel tools, `screenshot`, `left_click`, `type`, `zoom` and the rest. The [tool page](https://platform.claude.com/docs/en/agents-and-tools/tool-use/computer-use-tool) says the application runs every call in an environment it controls, and it recommends a VM, no login secrets, and a domain allow list. That is a model API contract. Argo's Agents already have tools. Do not make them speak pixel coordinates when a ref exists |
| ScreenCaptureKit plus AXUIElement, written here | What Cua already wraps. Screen Recording and Accessibility prompts, per-window capture, `AXUIElementPerformAction`, and background events through private window services. Easy to get wrong, and easy to steal focus |
| A Lume macOS VM per Session | Two guests maximum, tens of gigabytes each, and a second copy of the apps. The right tool for a hostile or fully isolated task. The wrong default |

One lease for the Mac. Cua already serialises native input, and two Agents in two apps will still fight over focus and dialogs. A second Session is told the desktop is in use. The person takes the lease from the Inspector, and the Agent's input is refused until they hand it back, the same rule as the Simulator.

The Agent must not drive Argo, Terminal, or System Settings privacy panes. Codex refuses terminal apps and itself for this reason. A click that dismisses a Permission request would make the ask theatre.

App identity is a Permission request the first time a Session uses that app. Remembered apps are a Settings list, not Always allow on the whole computer Operation. Keep sensitive apps closed unless the task names them. On this Mac the background path is the one Cua and Codex both offer, so the person can keep typing in another app. Do not take the real pointer unless the action comes back unverifiable and the person has allowed a foreground retry.

### How the person watches

The Simulator is the pattern, from [ADR-0070](../adr/0070-the-simulator-streams-through-idb-companion.md). Frames travel over the Server's existing authenticated channel. Input has one holder. A person's touch takes it at once and nothing hands it back on a timer. The browser and the desktop are Inspector tabs of the same kind as the Simulator. `app.screenshot` stays a single picture.

Screen sight is a single picture, held in memory, and the contract says it is never stored and never drawn in the Feed. A live browser is a stream. For a page Argo's Chromium owns, [Page.startScreencast](https://chromedevtools.github.io/devtools-protocol/tot/Page/#method-startScreencast) is the source. For the person's Chrome, the extension's debugger connection is the source. For a desktop window, Cua's screenshot, or ScreenCaptureKit of that window, is the source. Start at a few frames a second. ADR-0070 rejected a raw MJPEG stream because it was tens of megabits. JPEG frames from a screencast, quality turned down, are the first cut. Move to H264 only if the channel shows it is needed.

The Feed gets a short row for each action, the way a Tool call already appears. It does not get a video.

## 4. What to build

### Operations

Put these on the existing registry. Names follow the noun.verb rule. Each Operation has one tier. A Permission request that depends on the host or the app is raised in the Operation, because `askWhen` only matches a fixed list of param values. One Argo instruction, under the 1,000 character cap [ADR-0053](../adr/0053-core-gives-every-session-argo-instructions.md) sets for each instruction, tells the Agent the ids and the two rules: use the Session browser unless the person asked for their Chrome, and never type a password. The Todo list stays the first instruction.

| Id | Tier | What the Operation asks |
| --- | --- | --- |
| `browser.open` | act | Opens the Session browser, or attaches a tab group in the person's Chrome |
| `browser.snapshot` | read | Nothing |
| `browser.navigate` | act | A Permission request when the target is the person's Chrome, or the URL is a new external origin. Localhost on the Session browser runs. Allow once only |
| `browser.click` | act | A Permission request on the person's Chrome when the snapshot calls the control a submit, buy or delete. A password field refuses, and the Inspector takes over |
| `browser.type` | act | Refuses a password and a password field, then the Inspector takes over |
| `browser.screenshot` | read | Nothing. The picture goes to the Agent and to the Inspector |
| `computer.listWindows` | read | Nothing |
| `computer.snapshot` | act | A Permission request the first time that Session uses that app. The card names the app |
| `computer.click`, `computer.type` | act | The same first-time app ask, then the call runs while that Session holds the app. A secure field refuses |

`browser.open` takes a target, `session` or `chrome`. That is the whole mode switch. A new origin on `chrome` asks even after `browser.open` was allowed, because opening Chrome is not permission to use a bank.

### Build steps

1. Session browser. Playwright launched by the Server, one user data directory per Session, clean env, mock keychain, deleted on archive. Operations above, Session target only. Snapshot refs, not coordinates. Inspector tab fed by `Page.startScreencast`. Take over and hand back, copied from the Simulator's input holder. A password field pauses. Localhost does not ask. A new external origin asks once in that Session.
2. Show window, idle close, and a cap on how many Chromium processes the Mac will run. Measure the cap on this machine before picking the number.
3. Person's Chrome. Install and document the Playwright extension. One Server-side connection. Tab group per Session. Lease. Origin Permission request. No eval, no cookies, no code tool. Settings list for sites the person wants remembered.
4. Desktop. Install Cua Driver so `CuaDriver.app` holds Accessibility and Screen Recording. Operations call `get_window_state` and the click and type tools. One Mac lease. App list in Settings. Refuse Argo, Terminal and privacy prompts. Skip `cua-perception`. Do not enable `existing_profile` until step 3 has been used and is not enough, because it asks for Full Disk Access.
5. Only if a task must be fully isolated: one Lume VM, started by a person, not by every Session. Two guests is the platform limit.

### Reuse or build

| Need | Reuse | Build |
| --- | --- | --- |
| Page snapshot, click, type, navigation | Playwright | The Operations, the password refusal, the origin ask |
| Logged-in Chrome | Playwright extension | The lease, the tab-group ownership, the Settings site list |
| Live view | CDP screencast, and the Simulator's channel and input holder | The Inspector tab |
| Desktop tree and background click | Cua Driver | The lease, the app list, the list of apps it must not touch |
| macOS VM | Lume, later | Nothing until a person asks |
| Screen capture and accessibility, written here | | Skip. Cua Driver already wraps both |
| Native messaging host | | Skip. The Playwright extension covers the person's Chrome |
| Codex `cua_repl` or the Sky helper | | Unavailable. The access host is the desktop app |
| Second MCP server of Playwright tools | | Skip. It contradicts ADR-0044 and ADR-0053, misses pi, and exposes `browser_run_code_unsafe` |
| Cua Spaces, Keyvault, teleport | | A different product, and not MIT |
| 1Password fill, locked-screen unlock, full CDP | | Later, each with its own ask |

## Unverified

- The access-host table, the preload one-liner, the host name `com.openai.codexextension`, the extension id, and the plugin directory layout come from GitHub issues whose authors read installed files. This research did not open ChatGPT.app or `~/.codex/plugins` on this Mac. The official docs agree with the outcome, that CLI and IDE Browser does not work, and they do not publish the pipe protocol.
- A single write-up of ChatGPT.app 26.928.21956 reported `playwright` in the bundled package map and no trycua reference. Not repeated here. Do not treat Codex as a Playwright embed, or as a Cua embed, on that basis.
- Two Playwright extension clients were not attached here. The README gives each client its own tab group and a color no other client uses, which is the documented concurrent shape.
- The frame rate and byte cost of `Page.startScreencast` into the Inspector were not measured. The Simulator's H264 choice was measured for idb, not for Chrome.
- How many Chromium processes this Mac can hold, one per active Session, was not measured.
- pi's refusal of client `mcpServers` is from the 2026-11-21 research in [MCP servers for every Agent](mcp-servers-for-every-agent.md). It was not re-tested against today's pi.
- Cua's Full Disk Access requirement on macOS 27 is from Cua's docs, not from a run on this Mac. The OS version here is 27, so the requirement would apply if that attach path were used.
- Claude in Chrome's side panel, Cowork rollout and 1Password beta were read from Anthropic's help page and not exercised.
- No Operation in this document exists in the registry yet. The ids are a proposal for the build.
