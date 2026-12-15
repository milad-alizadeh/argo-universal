# Plugins reach Argo's signed helpers on the PATH the Server gives them

This amends [ADR-0030](0030-plugins-get-only-the-capabilities-their-manifest-declares.md) (owner, 2026-12-15). A first-party Plugin may need a native program that Argo builds and signs, as the Apple Calendar Plugin needs `argo-eventkit` to reach EventKit. A `process:exec` command is a bare name on the Server's PATH or an absolute path, and the program lives inside `Argo.app`, whose path the Plugin cannot know. The research is in [Apple Reminders and Calendar for Agents](../research/apple-reminders-calendar-for-agents.md), §6.

## Decision

- **Argo's helpers live in one folder.** The packaged App carries them in `Argo.app/Contents/Resources/helpers/`. A development run of the desktop App builds them into `apps/desktop/.native/helpers/`. The folder holds only programs Argo builds for Plugins. `argo-screen-share`, which the App runs itself, stays outside it.
- **The desktop App names the folder to the Server.** It starts the Supervisor with `ARGO_HELPERS_DIR` set to that folder, and the Supervisor's Engine inherits it.
- **The Server puts the folder first on a Plugin command's PATH.** A program found there wins over one of the same name elsewhere on PATH. A Server that has no `ARGO_HELPERS_DIR`, such as `argo server` started in a terminal, gives Plugins the PATH it always gave them.
- **A Plugin names a helper as a bare command**, for example `{ "kind": "process:exec", "command": "argo-eventkit", "args": ["reminders.create"] }`. The Capability rules of ADR-0030 apply unchanged. A helper's arguments are one fixed verb each, and its inputs travel as JSON on stdin, so no pattern needs `**`.
- **A helper that needs a macOS privacy grant stays attributed to Argo.app.** It never disclaims responsibility, so the grant belongs to Argo.app and no other local process can reuse it. The usage keys and entitlements go in Argo.app's own Info.plist and signature.
- **A feature that needs a helper works only on a Server the desktop App started.** A spike on 2026-12-15 showed that a helper started under the App's detached Supervisor is attributed to the App while the App runs. Once the App quits with keep-running on, every new helper is responsible for itself, and reopening the App does not restore attribution to the Server that kept running. A terminal-started Server is attributed to the terminal. A terminal-started Server has no helper folder, so the Plugin finds no helper and tells the person to start the Server from the App. A helper that macOS holds responsible for itself detects it and answers `notAttributed`, telling the person to restart the Server from the App, instead of asking macOS under its own name.

## Considered options

- **A Capability form that names a program inside the Plugin's own folder.** Rejected: ADR-0030 keeps the Plugin folder read-only to the Plugin but never discusses running code from it, and a signed program in a Plugin folder would invite third-party Plugins to ship their own native code.
- **Core-owned Operations for EventKit, with no Plugin.** Rejected: it contradicts [ADR-0025](0025-plugins-run-on-the-server-and-draw-argo-components.md), under which everything beyond Agents, Sessions and the Feed is a Plugin.
- **A self-responsible helper with its own Info.plist.** Rejected: any local process could run it and reuse its Calendar and Reminders grant. FradSer's `mcp-server-apple-events` removed its shim for this reason, and iMCP checks its caller's signature instead.
