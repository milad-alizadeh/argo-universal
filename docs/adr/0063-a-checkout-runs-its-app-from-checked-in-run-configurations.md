---
status: accepted
---

# A Checkout runs its app from checked-in Run Configurations, in Terminals the Server owns

Owner-approved decision, 2026-11-19, from a grilling Session. Prior art is in [run-configurations.md](../research/run-configurations.md).

Argo starts, stops and shows a Project's own app — a dev server, a simulator build, a worker — from a Runs card in the Workbench. Each provider has its own way to do this, such as Claude Code's `.claude/launch.json`. Argo defines one that does not depend on any Agent, so people and every Agent use the same Run Configurations through the same Operations.

## Where Run Configurations live

Run Configurations live in `.argo/run.json` (JSONC) in the Session's Checkout. The file is checked in, so it is shared with the team, follows the branch, shows in the diff, and any Agent can write it as an ordinary file. The DB holds only personal overrides as Project settings: auto-start, pinned ports and env values. There is no gitignored `run.local.json`; no surveyed tool uses one, and VS Code layers user settings the same way.

A drafting Operation writes a first `.argo/run.json` from `package.json` scripts, `Procfile`, `.vscode/launch.json` and `.claude/launch.json`. Argo reads those files only to draft; it never runs them directly.

A Run Configuration has `name`, `command`, `cwd`, `env`, and optionally `port`, `url`, `ready` and `app`. `ready` is an output pattern or "the port is listening". A group has `members` and a `stopAll` setting. Install and setup steps are not part of a Run Configuration.

## Ownership

A Run belongs to a Checkout, not a Session. Sessions that share the main checkout see and control the same Runs; a Session in its own worktree sees only its own. Runs and Terminals run on the Server Device (ADR-0002); Apps only control and show them.

Runs are a separate engine and table from Background Tasks. Both share `packages/process`, the output blobs and the login-shell environment. Background Tasks are one-off Agent tool calls; Runs are long-lived, restartable and named by config.

## Ports

Each Checkout gets a block of ports and receives `$PORT` and `$ARGO_PORT_0..n`, the same pattern as Conductor's port block. A Run Configuration may pin a fixed port, for example an OAuth callback. Then only one Checkout can run it at a time, and a second start names the Session that holds the port.

## Terminals

Every Run is a real terminal (PTY), not a log view: a person types into it as into any terminal, for example `r` to reload Expo. A person can also open plain shell Terminals in the Checkout. Each Run and each Terminal is its own Inspector tab, using the Inspector's existing tabs; there is no nested tab strip. The phone gets the same interactive terminal with a key row (Esc, Tab, Ctrl, arrows, Enter) and scrolls its scrollback with a swipe, which goes to a program tracking the mouse as wheel input (#2708). All output is also recorded, so Agents can read it and Apps can replay it after reconnecting.

## Lifecycle and trust

- Stop sends SIGTERM to the process group, then SIGKILL after a grace period, then kills anything still listening on the Run's port. Surveyed tools leak child processes without that last step.
- Closing a shell's tab ends it. Closing a Run's tab only hides it.
- Archiving the Session or removing the Checkout ends everything in it.
- Runs and Terminals end with the Server. After a crash, recovery marks them lost and kills their process groups; nothing reattaches.
- A fresh clone never starts anything by itself. Auto-start applies only after a person has started that Run Configuration once in that Project.

## Operations

`run.start`, `run.stop` and `run.restart` are tier `act`. `run.start` waits until the Run is ready, then returns its URL and port, or the output tail on timeout. `run.status`, `run.logs` and `terminal.read` are reads. Agents may send input with `terminal.send` only to Runs, never to a person's own shell Terminals.

## Considered Options

- **DB-only storage.** Rejected: not shared, not per-branch, invisible in review.
- **Reading `.vscode/launch.json` or `.claude/launch.json` as the source.** Rejected: one is debugger-shaped and the other ties Argo to one provider. They are import sources only.
- **A read-only log view first.** Rejected by the owner: dev servers need keystrokes.
- **A Plugin.** Rejected: Plugin processes are capped and timed out (ADR-0030), and Agents need core Operations (ADR-0044).

## Consequences

- On the phone, the URL is `localhost` on the Server Device, so v1 shows it but opens it only on that Device's Apps. Proxying it to Paired Devices and an in-app preview pane are later work.

## Amendment, 2026-12-02: a Run can say it serves a mobile app

Owner-approved for #2625 (Play an Expo app from its Checkout). A Run Configuration may carry an optional `app` block. Every field is optional except `kind`, so every existing file stays valid:

```jsonc
{
  "name": "expo",
  "command": "expo start --dev-client --port $PORT",
  "cwd": "apps/mobile",
  "app": {
    "kind": "expo", // the toolchain: "expo", or "react-native" for a bare React Native app
    "platform": "ios", // the Simulator platform; "ios" only for now, and the default
    "root": "apps/mobile", // the app's folder, relative to the Checkout; by default the Run's cwd
    "build": "pnpm ios:build" // builds and installs the native app on $ARGO_DEVICE_UDID; by default `expo run:ios` (which runs prebuild), or `react-native run-ios` for "react-native"
  }
}
```

- The block marks the Run as the one whose Play opens the app in the Simulator ([ADR-0070](0070-the-simulator-streams-through-idb-companion.md)). The Run itself starts, stops and recovers exactly as any Run does. The Run card's Play on a Run with an `app` block opens the app in the Simulator instead, which starts that Run first and then the app. `app.build` is a command and `app.root` says where it runs, so both are part of the Run's fingerprint: changing either asks for a person's first start again before auto-start applies, as changing `command` does.
- Play prefers sources in this order: a Run Configuration with an `app` block (or one whose command starts Metro from an app's folder), then a `package.json` script that starts Expo or `react-native start`, then read-only discovery of an Expo app with a development client or a bare React Native app. Only the best source that has any is used. More than one in it makes Argo ask which to run. Package or folder presence alone never picks a workflow.
- A script or discovered command is not a Run Configuration yet. Choosing it saves it to `.argo/run.json` with an `app` block, in the Checkout's own file, keeping the file's comments, so it is explicit from then on. Nothing is written until a person or an Agent plays it.
- The Run's `$PORT` is the Metro port. The development client is opened on that port only, and Play checks, through Metro's own inspector list, that the app connected to it. Another Checkout's Metro is asked only to see whether it still shows the app on the device, and its app on a shared device is never overwritten.

### Amendment, 2026-12-02: bare React Native (#2626)

`app.kind` gains `"react-native"`; a file without it, or with `"expo"`, reads as before. The same Play flow, fingerprint cache, holder rules and chooser apply.

- A bare app is found in the Checkout's root, in `apps/*` and in the folders its workspaces name (`package.json` `workspaces`, `pnpm-workspace.yaml`): a folder with `react-native` in its `package.json` and an `ios/*.xcodeproj` whose app target names a bundle id. A folder an Expo `app.json` already names is an Expo app, once. Metro runs from, and the build runs in, the app's folder, so a monorepo's app resolves its own `metro.config.js` and workspace packages. A discovered command is `npx --no-install react-native start --port $PORT`; it never fetches a package.
- The native fingerprint is `@expo/fingerprint`'s, which hashes bare projects; a JavaScript-only edit leaves it, a native change or an unreadable fingerprint builds. The build is `react-native run-ios --no-packager --udid <device> --mode Debug`, or `app.build`.
- A bare app learns its Metro at launch, not at build time: Play starts it with the launch argument `-RCT_jsLocation localhost:<Metro port>`, which React Native reads as a user default for that launch only. Nothing about the port is in the binary, so one build serves Checkouts whose Metros run on different ports, and the build cache and the holder rules need no port in their keys. This was proven on React Native 0.88.1 with Xcode 27.2: one installed binary connected to Metros on 8097 and on 8098 in turn, Metro's inspector listing it with its bundle id and the device's name each time, and a launch without the argument did not connect to either.
- `-RCT_jsLocation` is read by React Native's `RCTBundleURLProvider`, which the stock template uses. An app that loads its bundle another way does not read it, and Play then fails at the JavaScript step with "did not connect to Metro".
- `react-native run-ios --no-packager` launches the app on the default Metro port while it installs, which may be another Checkout's Metro. Play ends the app right after the build, before opening it again on this Checkout's Metro, so it never stays attached elsewhere.
- A kept build is keyed by the native fingerprint, platform, profile, toolchain, bundle id, app toolchain and a hash of the build command, so a different app or build command never reuses it.

## Proposed amendment: Simulator uses Runs (pending Milad's approval)

A Run Configuration with an `app` block identifies the app even when its command wraps Metro in a workspace script.
When one app has a Run Configuration, opening the Simulator uses that Run.
When several apps have Run Configurations, their existing Play actions in Runs open the individual apps.

Play reuses a Run that is ready or starting. It can also use a local Expo server when Expo identifies the same app folder.
Play starts the Run only when there is no server to reuse.
A change to a custom build command can require a Run restart from Runs before the Simulator uses that command.
