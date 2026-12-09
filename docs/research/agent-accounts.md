# Agent accounts: which account, sign out, switch

Research date 2026-12-05. The source checks cover the ACP spec at [`69b215b`](https://github.com/agentclientprotocol/agent-client-protocol/tree/69b215b69a45d4fad91a767aefe0cd3cbda7b8bb) (schema v1.35.0), Claude ACP 0.115.0 at [`2c2c600`](https://github.com/agentclientprotocol/claude-agent-acp/tree/2c2c6008bfbb2f510e3d5fafb7b1ef0ca94ce243), Codex ACP 2.13.0 at [`c2fa0a4`](https://github.com/agentclientprotocol/codex-acp/tree/c2fa0a4225df83c690daeff03b7834e93af54914), Codex at [`a4f5ee3`](https://github.com/openai/codex/tree/a4f5ee362b77f5d11d0ddd4a82d408f2d8fe08dc) and Zed at [`56c528c`](https://github.com/zed-industries/zed/tree/56c528cfb6dbde41ff0f84bc202c18ce2b33dac1). Claude ACP 0.115.0 and Codex ACP 2.13.0 are the versions the Registry installs today. Argo code is cited at `2457d33d4`.

"Agent account" below means the account an Installed Agent is signed in to on one Server. It is not a glossary term. The glossary's **Account** is a Plugin sign-in ([GLOSSARY.md:265](../../GLOSSARY.md)).

## Short answer

- **ACP has a stable `logout` method.** An Agent advertises it with `agentCapabilities.auth.logout: {}`. The RFD was completed on 2026-05-21. [logout RFD](https://github.com/agentclientprotocol/agent-client-protocol/blob/69b215b69a45d4fad91a767aefe0cd3cbda7b8bb/docs/rfds/logout-method.mdx), [v1 authentication docs](https://github.com/agentclientprotocol/agent-client-protocol/blob/69b215b69a45d4fad91a767aefe0cd3cbda7b8bb/docs/protocol/v1/authentication.mdx#L196-L232)
- **ACP has an account display method, but it is unstable.** `auth/status` returns a `state` and a list of `accounts` (label, email, name, organization). The Agent pushes `auth/status_update` when it changes. The RFD moved to Preview on 2026-11-20. It is only in `schema.unstable.json`. [auth/status RFD](https://github.com/agentclientprotocol/agent-client-protocol/blob/69b215b69a45d4fad91a767aefe0cd3cbda7b8bb/docs/rfds/get-auth-state.mdx), [v1 unstable methods](https://github.com/agentclientprotocol/agent-client-protocol/blob/69b215b69a45d4fad91a767aefe0cd3cbda7b8bb/schema/v1/meta.unstable.json)
- **Both adapters Argo installs support both methods on ACP v1.** Claude ACP and Codex ACP advertise `auth: { logout: {}, status: {} }`. Each reports the plan as the label and the email.
- **Zed shows the account and a Log Out item** in the Agent panel menu. Log Out is ungated. The account rows are behind Zed's `acp-beta` flag.
- **Argo uses neither today.** It reads `authMethods`, runs sign-in, and shows a sign-in callout only after `auth_required`. It has no account display and no sign-out.
- **Switching account** has no ACP method. The conventional route is `logout`, then the Agent's own sign-in. Keeping two accounts signed in at once uses a separate config directory per account (`CLAUDE_CONFIG_DIR`, `CODEX_HOME`). That is CLI-specific, and it also splits Agent session history.

For Milad's case, each Mac's Server has its own CLI credential store, so each Server already has its own account. Argo needs to show it per Server and offer Sign out and Sign in. It does not need to manage config directories.

## What Argo does today

**Sign-in methods.** The Engine reads `authMethods` from the `initialize` response. It keeps `agent` and `terminal` methods in the Agent's order and drops other types. [auth-methods.ts:41-62](../../packages/engine/src/agents/acp/auth-methods.ts). Argo declares `auth: { terminal: true }` in its client capabilities. Claude ACP only offers terminal methods to a client that declares it. [initialize.ts:11-19](../../packages/engine/src/agents/acp/connection/initialize.ts)

**Running sign-in.** An `agent` method calls ACP `authenticate`. A `terminal` method runs the Agent's command with the method's args and env in a terminal the Engine owns. [authenticate.ts:122-141](../../packages/engine/src/agents/auth/authenticate.ts), [terminal-program.ts:25-33](../../packages/engine/src/agents/auth/terminal-program.ts). The terminal finishes on exit, or early on Zed's `claude-login` output patterns. [terminal-auth.ts:115-133](../../packages/engine/src/agents/auth/terminal-auth.ts), [vendor.ts:35-50](../../packages/engine/src/agents/vendor.ts)

**Scope.** A sign-in is keyed by Agent and Project. [auth-changes.ts:8-23](../../packages/engine/src/agents/auth/auth-changes.ts), [auth-launch.ts:7-24](../../packages/engine/src/agents/auth/auth-launch.ts). ADR-0004 says so: "A sign-in belongs to one Agent and Project." [ADR-0004:15](../adr/0004-agents-run-on-subscriptions.md). The router exposes `authState`, `authenticate`, `cancelAuthenticate`, `authChanges` and the terminal procedures. Nothing reads the account or signs out. [router.ts:28-80](../../packages/engine/src/agents/auth/router.ts)

**The App.** The sign-in callout appears only for a Session whose Agent reported `auth_required`. [use-session-auth.ts:55-73](../../packages/client/src/features/sessions/hooks/use-session-auth.ts), [use-session-callout.ts:165-173](../../packages/client/src/screens/sessions/$id/use-session-callout.ts), [auth-callout.tsx](../../packages/client/src/features/sessions/components/auth-callout/auth-callout.tsx). The Agent's Settings page shows only its Launch environment. [agent-detail-view.tsx:26-51](../../packages/client/src/screens/settings/agents/$id/agent-detail-view.tsx)

**Launch environment.** `agent.setEnvironment` saves an Installed Agent's environment. It applies to the next Session after pooled connections close. [registry.ts:84-95](../../packages/contracts/src/operations/registry.ts). The final environment is the login shell, then the saved environment, then the vendor module's values. For `claude-acp` the vendor module sets `ANTHROPIC_API_KEY` to empty so Claude uses the subscription. [agent-environment.ts:69-84](../../packages/engine/src/agents/launch/agent-environment.ts), [vendor.ts:39](../../packages/engine/src/agents/vendor.ts). A terminal sign-in uses the same launch plus the method's args and env. [terminal-program.ts:26-33](../../packages/engine/src/agents/auth/terminal-program.ts)

**Usage limits and the account.** Usage limits are kept once per Agent per Server, not per Project. [ADR-0072:11](../adr/0072-usage-limits-belong-to-the-agent-and-are-read-on-demand.md), [usage-limits.ts:124](../../packages/engine/src/agents/usage-limits/usage-limits.ts). An account read starts the Agent's CLI with the Installed Agent's launch environment and no Project. [account-refresh.ts:16-20](../../packages/engine/src/agents/usage-limits/account-refresh.ts), [ADR-0072:16](../adr/0072-usage-limits-belong-to-the-agent-and-are-read-on-demand.md)

- Claude: the reader runs the adapter's `--cli` passthrough. It sends a control `initialize`, then `get_usage`. [vendor-account-protocols.ts:41-56](../../packages/engine/src/agents/vendor-account-protocols.ts). The Agent SDK's `SDKControlInitializeResponse` carries `account: AccountInfo`, with `email`, `organization`, `subscriptionType`, `apiKeySource` and `apiProvider`. [Agent SDK 0.3.333 sdk.d.ts](https://unpkg.com/@anthropic-ai/claude-agent-sdk@0.3.333/sdk.d.ts). Argo checks only whether that reply failed and discards it. [account-usage-process.ts:102-114](../../packages/engine/src/agents/account-usage-process.ts)
- Codex: the reader runs `cli app-server` and sends `account/rateLimits/read`. [vendor-account-protocols.ts:76-86](../../packages/engine/src/agents/vendor-account-protocols.ts). The same app-server answers `account/read` with `email`, `planType` and `workspaceName`, and `account/logout`. [Codex account.rs:24-53](https://github.com/openai/codex/blob/a4f5ee362b77f5d11d0ddd4a82d408f2d8fe08dc/codex-rs/app-server-protocol/src/protocol/v2/account.rs#L24-L53), [common.rs:1469 and 1634](https://github.com/openai/codex/blob/a4f5ee362b77f5d11d0ddd4a82d408f2d8fe08dc/codex-rs/app-server-protocol/src/protocol/common.rs#L1469). Argo already uses that app-server's `getAuthStatus` for the GPT-Live token. [app-server-ask.ts:52-110](../../packages/engine/src/conversation/providers/gpt-live/app-server-ask.ts)
- `agent.getUsage` returns `agent`, `name`, `observedAt`, `reported` and `limits`. It names no account. [agent-usage.ts:18-24](../../packages/contracts/src/operations/agent-usage.ts), [engine agent-usage.ts:57-90](../../packages/engine/src/operations/agent-usage.ts)

So the usage readers use the same credentials as Sessions. They could report the account too, but today they do not.

## ACP spec

**`logout` (stable).** The method takes `{}` and returns `{}`. A Client MUST NOT call it unless the Agent advertises `agentCapabilities.auth.logout`. After it, new Sessions need sign-in again. What happens to running Sessions is up to the Agent: it may end them, keep them, or answer `auth_required`. [v1 authentication.mdx:196-232](https://github.com/agentclientprotocol/agent-client-protocol/blob/69b215b69a45d4fad91a767aefe0cd3cbda7b8bb/docs/protocol/v1/authentication.mdx#L196-L232). The method is in the stable v1 method list. [schema/v1/meta.json](https://github.com/agentclientprotocol/agent-client-protocol/blob/69b215b69a45d4fad91a767aefe0cd3cbda7b8bb/schema/v1/meta.json). The changelog records "Stabilize logout method" in 0.13.3, 2026-05-22. [CHANGELOG.md](https://github.com/agentclientprotocol/agent-client-protocol/blob/69b215b69a45d4fad91a767aefe0cd3cbda7b8bb/CHANGELOG.md). The RFD names account switching as a reason for the method. [logout RFD](https://github.com/agentclientprotocol/agent-client-protocol/blob/69b215b69a45d4fad91a767aefe0cd3cbda7b8bb/docs/rfds/logout-method.mdx). The TypeScript SDK 1.7.0 that Argo pins already has `logout`. [pnpm-workspace.yaml:31](../../pnpm-workspace.yaml)

**`auth/status` and `auth/status_update` (Preview, unstable).** Key rules from the RFD: [get-auth-state.mdx](https://github.com/agentclientprotocol/agent-client-protocol/blob/69b215b69a45d4fad91a767aefe0cd3cbda7b8bb/docs/rfds/get-auth-state.mdx)

- The Agent advertises `agentCapabilities.auth.status: {}`. Clients MUST check it first.
- `state` is `authenticated`, `unauthenticated`, `not_required` or `unknown`. `authenticated` means credentials are present, not that they are valid.
- `accounts` is display only. Each has `label` (such as "Claude Max"), and optional `description`, `active`, `name`, `email` and `organization`. Clients MUST NOT use it to decide sign-in. They MUST NOT treat an email as a stable account id. They SHOULD NOT log it or send it elsewhere.
- `auth/status` has no side effects and never answers `auth_required`.
- The notification is a full snapshot per connection, sent on change, including after `authenticate`, `logout` and a sign-in in another terminal.
- A Client MAY treat a changed snapshot as a reason to re-check a cached outcome.
- Auth is connection-wide. It does not vary by Session or working directory in this proposal. Quota, credits and expiry are left to `_meta`.

Status: accepted as Draft 2026-07-21, moved to Preview 2026-11-20, "the capability, request, and notification remain unstable". The schema marks each type **UNSTABLE**. [schema/v1/schema.unstable.json](https://github.com/agentclientprotocol/agent-client-protocol/blob/69b215b69a45d4fad91a767aefe0cd3cbda7b8bb/schema/v1/schema.unstable.json). The TypeScript SDK exposes it as `unstable_authStatus` and `unstable_authStatusUpdate` in 2.x. 1.7.0 does not have it. (Checked in the npm packages, `@agentclientprotocol/sdk` 1.7.0 and 2.12.1.)

**Auth method types.** `agent` is the default. `terminal` is stable: the Client runs the Agent's own command with the method's `args` and `env`, waits for exit 0, then reconnects. ACP defines no in-band success pattern. [v1 authentication.mdx:169-195](https://github.com/agentclientprotocol/agent-client-protocol/blob/69b215b69a45d4fad91a767aefe0cd3cbda7b8bb/docs/protocol/v1/authentication.mdx#L169-L195). The Terminal Authentication RFD was completed 2026-08-20. The `env_var` type was removed on 2026-07-27. [auth-methods.mdx:185-197](https://github.com/agentclientprotocol/agent-client-protocol/blob/69b215b69a45d4fad91a767aefe0cd3cbda7b8bb/docs/rfds/auth-methods.mdx#L185-L197)

**Other.** There is no ACP method to switch accounts or list stored accounts. The unstable providers API (`providers/list`, `providers/set`, `providers/disable`) lets a Client route model traffic. It does not choose the Agent's own login. [meta.unstable.json](https://github.com/agentclientprotocol/agent-client-protocol/blob/69b215b69a45d4fad91a767aefe0cd3cbda7b8bb/schema/v1/meta.unstable.json)

**`_meta`.** ACP defines no account fields in `_meta`. What sits there is adapter-specific: Claude ACP's `_meta.claudeCode.plan` and `kind` on each account, and the `_meta.authStatus` marker both adapters advertise for the older `_auth/status_update` push. The `auth/status` RFD leaves quota, credits and expiry to `_meta`. Argo should not depend on any of it.

## Claude ACP and Claude Code

**Methods.** With `auth.terminal`, the adapter offers `claude-ai-login` (`--cli auth login --claudeai`) and `console-login` (`--cli auth login --console`). On a remote machine (`NO_BROWSER`, SSH, `CLAUDE_CODE_REMOTE`) it offers `claude-login` (`--cli`, the `/login` TUI) instead of the first. [auth-methods.ts:22-83](https://github.com/agentclientprotocol/claude-agent-acp/blob/2c2c6008bfbb2f510e3d5fafb7b1ef0ca94ce243/src/auth-methods.ts#L22-L83)

**Account identity.** The adapter advertises `auth: { logout: {}, status: {} }` on v1. [v1/acp-agent.ts:2017-2021](https://github.com/agentclientprotocol/claude-agent-acp/blob/2c2c6008bfbb2f510e3d5fafb7b1ef0ca94ce243/src/v1/acp-agent.ts#L2017-L2021). It reads the identity by running `claude auth status --json`. [auth-status-reporter.ts:285](https://github.com/agentclientprotocol/claude-agent-acp/blob/2c2c6008bfbb2f510e3d5fafb7b1ef0ca94ce243/src/auth-status-reporter.ts#L285). It maps it to one active account: label such as "Claude Max", `email`, `organization`, and `_meta.claudeCode.plan` and `kind`. A logged-out CLI is `unauthenticated`. No read yet is `unknown`. [auth-status.ts:115-134](https://github.com/agentclientprotocol/claude-agent-acp/blob/2c2c6008bfbb2f510e3d5fafb7b1ef0ca94ce243/src/auth-status.ts#L115-L134). It re-reads at `initialize`, after `authenticate` or `logout`, at each new Session, at the start of each prompt, and on each `auth/status`. That catches a login or logout done in another terminal. [auth-status.ts:15-36](https://github.com/agentclientprotocol/claude-agent-acp/blob/2c2c6008bfbb2f510e3d5fafb7b1ef0ca94ce243/src/auth-status.ts#L15-L36). It also pushes the older `_auth/status_update` extension, advertised in `agentCapabilities._meta.authStatus`. [auth-status.ts:1-14](https://github.com/agentclientprotocol/claude-agent-acp/blob/2c2c6008bfbb2f510e3d5fafb7b1ef0ca94ce243/src/auth-status.ts#L1-L14). `logout` arrived in 0.53.0, `_auth/status_update` in 0.75.0 and `auth/status` in 0.104.0. [CHANGELOG.md](https://github.com/agentclientprotocol/claude-agent-acp/blob/2c2c6008bfbb2f510e3d5fafb7b1ef0ca94ce243/CHANGELOG.md)

**Logout.** ACP `logout` clears any gateway or provider routing, then runs `claude auth logout`, then re-reads the identity. An API key from the environment or an `apiKeyHelper` survives it, so the re-read may still report a credential. [v1/acp-agent.ts:2575-2619](https://github.com/agentclientprotocol/claude-agent-acp/blob/2c2c6008bfbb2f510e3d5fafb7b1ef0ca94ce243/src/v1/acp-agent.ts#L2575-L2619), [auth-status-reporter.ts:369-373](https://github.com/agentclientprotocol/claude-agent-acp/blob/2c2c6008bfbb2f510e3d5fafb7b1ef0ca94ce243/src/auth-status-reporter.ts#L369-L373). The comment says a running CLI picks up the logout by itself. The adapter hides the `/login` and `/logout` slash commands. [slash-commands.ts:41-50](https://github.com/agentclientprotocol/claude-agent-acp/blob/2c2c6008bfbb2f510e3d5fafb7b1ef0ca94ce243/src/slash-commands.ts#L41-L50)

**Where Claude Code keeps credentials.** From the [Claude Code authentication docs](https://code.claude.com/docs/en/authentication):

- macOS: the Keychain. If the Keychain refuses the write, `~/.claude/.credentials.json` (mode 0600). Linux: that file.
- With `CLAUDE_CONFIG_DIR` set, the file lives under that directory, and the Keychain entry is keyed to that directory. A different `CLAUDE_CONFIG_DIR` reads a different entry.
- "Log in with multiple accounts": give each account its own config directory. Each has its own settings, session history and login. Exception: two Console sign-ins without an API key are not kept apart, because those live outside the config directory.
- Precedence: cloud provider variables, `ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_API_KEY`, `apiKeyHelper`, `CLAUDE_CODE_OAUTH_TOKEN`, Anthropic profiles, then the subscription login.
- `/logout` (or `claude auth logout`) removes the stored login.

`claude auth status` prints JSON and exits 1 when logged out. Its JSON includes `configDirectory` and `authMethod` (`none`, `claude.ai`, `oauth_token`, `api_key`, `api_key_helper`, `third_party`). [CLI reference](https://code.claude.com/docs/en/cli-reference). The adapter reads `CLAUDE_CONFIG_DIR` for its own paths too, including `<config>/projects`, where Session transcripts live. [paths.ts:4-12](https://github.com/agentclientprotocol/claude-agent-acp/blob/2c2c6008bfbb2f510e3d5fafb7b1ef0ca94ce243/src/paths.ts#L4-L12)

## Codex ACP and Codex CLI

**Methods.** All are `agent` methods: `api-key`, `chat-gpt` (browser on the Server Device, omitted under `NO_BROWSER`), `chat-gpt-device-code` (only for a client with URL elicitation, which Argo does not declare), and `gateway` (only with a client `_meta` flag). [CodexAuthMethod.ts:72-85](https://github.com/agentclientprotocol/codex-acp/blob/c2fa0a4225df83c690daeff03b7834e93af54914/src/CodexAuthMethod.ts#L72-L85)

**Account identity.** v1 `initialize` advertises `auth: { logout: {}, status: {} }` and the `_meta.authStatus` marker. [CodexAcpServer.ts:962-985](https://github.com/agentclientprotocol/codex-acp/blob/c2fa0a4225df83c690daeff03b7834e93af54914/src/CodexAcpServer.ts#L962-L985). The identity comes from app-server `account/read`. A ChatGPT account becomes label "ChatGPT Plus" (or the plan), with `email` and the workspace name as `organization`. An API key is "OpenAI API key". [AuthStatusMeta.ts:80-95 and 172-205](https://github.com/agentclientprotocol/codex-acp/blob/c2fa0a4225df83c690daeff03b7834e93af54914/src/AuthStatusMeta.ts#L80-L95). Changes in another terminal arrive through the app-server's `account/updated` push. That push has no email, so the adapter keeps the last one when the kind is unchanged. [AuthStatusMeta.ts:14-26 and 210-240](https://github.com/agentclientprotocol/codex-acp/blob/c2fa0a4225df83c690daeff03b7834e93af54914/src/AuthStatusMeta.ts#L14-L26). `auth/status` on v1 arrived in 2.9.0. [CHANGELOG.md](https://github.com/agentclientprotocol/codex-acp/blob/c2fa0a4225df83c690daeff03b7834e93af54914/CHANGELOG.md)

**Logout.** ACP `logout` calls app-server `account/logout` and waits for `account/updated`. [CodexAcpServer.ts:2843-2850](https://github.com/agentclientprotocol/codex-acp/blob/c2fa0a4225df83c690daeff03b7834e93af54914/src/CodexAcpServer.ts#L2843-L2850), [CodexAcpClient.ts:456-461](https://github.com/agentclientprotocol/codex-acp/blob/c2fa0a4225df83c690daeff03b7834e93af54914/src/CodexAcpClient.ts#L456-L461). It also accepts the extension method `authentication/logout`. [CodexAcpServer.ts:1126-1131](https://github.com/agentclientprotocol/codex-acp/blob/c2fa0a4225df83c690daeff03b7834e93af54914/src/CodexAcpServer.ts#L1126-L1131)

**Where Codex keeps credentials.** From the [Codex auth docs](https://learn.chatgpt.com/docs/auth): `cli_auth_credentials_store` is `file` (`auth.json` under `CODEX_HOME`, default `~/.codex`), `keyring`, `auto` or `ephemeral`. `codex login status` shows the active method. `codex logout` clears the stored credentials. The docs do not cover multiple accounts. In source, the keyring entry is service `Codex Auth`, account `cli|<first 16 hex of SHA-256 of the canonical CODEX_HOME>`. So each `CODEX_HOME` has its own keyring entry. [storage.rs:307-321](https://github.com/openai/codex/blob/a4f5ee362b77f5d11d0ddd4a82d408f2d8fe08dc/codex-rs/login/src/auth/storage.rs#L307-L321). `codex login status` prints "Logged in using ChatGPT" without the email. [login.rs:576-613](https://github.com/openai/codex/blob/a4f5ee362b77f5d11d0ddd4a82d408f2d8fe08dc/codex-rs/cli/src/login.rs#L576-L613). `CODEX_HOME` also holds the thread index and rollouts. [CodexHomeWatcher.ts:1-15](https://github.com/agentclientprotocol/codex-acp/blob/c2fa0a4225df83c690daeff03b7834e93af54914/src/CodexHomeWatcher.ts#L1-L15)

## Gemini CLI (brief)

Gemini CLI's ACP mode offers `agent` methods: Log in with Google, Gemini API key, Vertex AI and AI API Gateway. It advertises no `logout` or `auth/status`. [acpRpcDispatcher.ts:47-85](https://github.com/google-gemini/gemini-cli/blob/8ba1fdb293b6647f5f66a0a2fe91cb590d16b6f6/packages/cli/src/acp/acpRpcDispatcher.ts#L47-L85)

## Zed and other ACP clients

Zed puts the account in the Agent panel's options menu. When the connection has an auth status, the menu shows the active accounts as muted rows: `label · detail`. The detail is the first of organization, name, email or description. Below that come "Reauthenticate" (when the Agent has methods) and "Log Out" (when it advertises `auth.logout`). [agent_panel.rs:131-167](https://github.com/zed-industries/zed/blob/56c528cfb6dbde41ff0f84bc202c18ce2b33dac1/crates/agent_ui/src/agent_panel.rs#L131-L167), [agent_panel.rs:5907-5922](https://github.com/zed-industries/zed/blob/56c528cfb6dbde41ff0f84bc202c18ce2b33dac1/crates/agent_ui/src/agent_panel.rs#L5907-L5922)

- `supports_logout` is `agent_capabilities.auth.logout.is_some()`. It is not gated. [acp/v1.rs:1739-1745](https://github.com/zed-industries/zed/blob/56c528cfb6dbde41ff0f84bc202c18ce2b33dac1/crates/agent_servers/src/acp/v1.rs#L1739-L1745)
- After a successful logout, Zed re-queries auth status and sets the view to unauthenticated. The existing thread stays. [conversation_view.rs:3926-3955](https://github.com/zed-industries/zed/blob/56c528cfb6dbde41ff0f84bc202c18ce2b33dac1/crates/agent_ui/src/conversation_view.rs#L3926-L3955)
- Auth status is only tracked with the `acp-beta` feature flag, and only when the Agent advertises `auth.status`. [acp/v1.rs:609-613 and 757](https://github.com/zed-industries/zed/blob/56c528cfb6dbde41ff0f84bc202c18ce2b33dac1/crates/agent_servers/src/acp/v1.rs#L609-L613)
- Typing `/login` or `/logout` in a thread opens the sign-in flow, unless the Agent has its own `logout` command. [thread_view.rs:2301-2315](https://github.com/zed-industries/zed/blob/56c528cfb6dbde41ff0f84bc202c18ce2b33dac1/crates/agent_ui/src/conversation_view/thread_view.rs#L2301-L2315)
- Zed has no account switcher. Its docs say each external Agent owns its auth, and per-agent `env` lives under `agent_servers.<id>`. [external-agents.md](https://github.com/zed-industries/zed/blob/56c528cfb6dbde41ff0f84bc202c18ce2b33dac1/docs/src/ai/external-agents.md)

The RFD also lists Delta as a client that queries `auth.status` and follows updates. I did not read Delta's source.

## Standard, adapter-specific, CLI-specific

| Need | Standard ACP | Adapter-specific | CLI-specific |
| --- | --- | --- | --- |
| Which account | `auth/status`, `auth/status_update` (unstable) | `_auth/status_update` push; Claude `_meta.claudeCode.plan` | `claude auth status --json`; Codex app-server `account/read`; Claude SDK `initialize` `account` |
| Sign out | `logout` (stable) | Codex `authentication/logout` ext method | `claude auth logout`; `codex logout`; app-server `account/logout` |
| Sign in again | `authMethods` + `authenticate` / terminal (stable) | method ids and `_meta` | `claude auth login --claudeai`; `codex login` |
| Two accounts on one Server | none | none | `CLAUDE_CONFIG_DIR`, `CODEX_HOME` |

## Recommendation

Proposed, inferred from the sources above.

1. **Show the account through ACP `auth/status`.** Use it when the Agent advertises `auth.status`. Follow `auth/status_update`. Show the active account's label and its email or organization. Show nothing when the state is `unknown` or the capability is missing. This needs the SDK's `unstable_authStatus`, so a bump from 1.7.0 to 2.x. Because it is unstable, keep it behind one Engine module, as Zed keeps it behind `acp-beta`. The SDK bump is a major version and is not sized here. It should be its own ticket, done before the account work.
2. **Read it once per Agent per Server, not per Project.** That matches how the CLI stores credentials and ADR-0072. The read can use a Project-less connection with the Installed Agent's launch environment, like the usage read. Edge case: a Project's Claude settings can set an `apiKeyHelper`. The RFD resolves project-dependent credentials at `session/new`, so the Agent-level account is the default, not a promise for every Project.

   Per Server: an App paired with both Macs reads each Server's account from that Server, so Milad sees the work account under the MacBook and the personal one under the Mac mini. Each Agent page already belongs to one Server's Settings. The proposed ADR-0073 has a page carry its Server, which fits this. [ADR-0073](../adr/0073-the-app-keeps-one-query-cache-keyed-by-server-and-a-page-carries-its-server.md)
3. **Sign out with ACP `logout`.** Offer it only when `auth.logout` is advertised. Ask to confirm, and say that it also signs out the CLI on this Mac. Claude runs `claude auth logout`, and the terminal `claude` shares that store unless the user set another `CLAUDE_CONFIG_DIR`. After logout, re-read the status, and publish an auth change so every App sees "signed out".
4. **Switch account = Sign out, then Sign in.** Sign in uses the existing `authMethods` flow. Do not invent a switch method.
5. **Do not manage config directories in Argo yet.** One account per Server covers Milad's two Macs. A user who wants a second account on one Server can already set `CLAUDE_CONFIG_DIR` or `CODEX_HOME` in the Launch environment. Document the risks:
   - The directory also holds settings, MCP config, memory and Session transcripts. An Argo Session started under one directory cannot be resumed under another. The Agent will not find its Agent session.
   - Each directory gets its own Keychain or keyring entry. The CLI in the user's shell keeps its own default unless they alias it.
   - Claude Console sign-ins without an API key are not separated by directory.
   - The change applies only after pooled connections close.
6. **Tie identity to usage.** Store the account snapshot (label and email) with the Agent's Usage limits. When `auth/status_update` reports a different snapshot, drop that Agent's account readings and read again. The RFD allows that re-check. Add an optional `account` label to `agent.getUsage`, so an Agent answering "how much is left" can say for which account. Do not use the email as a key. This changes what `agent.getUsage` returns. It does not touch why usage is missing on the Mac mini; that fix belongs to another Session.
7. **Fallback when an Agent lacks `auth/status`.** Show no account. A vendor read is possible: the Claude `initialize` reply Argo already gets, and Codex `account/read` in the same app-server. ADR-0004 asks to remove each companion read once ACP covers it. Both installed adapters already cover it, so I would not add one.

### Running Sessions

ACP leaves running Sessions undefined after `logout`. Claude's CLI picks up the logout by itself. For Codex I did not confirm whether other app-server processes on the same `CODEX_HOME` notice before their next request. Argo already handles the outcome: a Turn that ends `auth_required` closes a Session that owns its process, and the resend opens a new process. [ADR-0004:17](../adr/0004-agents-run-on-subscriptions.md). Proposed: ask to confirm Sign out while Turns of that Agent run, and say they may stop.

## Proposed ADR

**Proposed.** Not in `docs/adr`. It amends ADR-0004 ("Agents sign in through ACP", file `0004-agents-run-on-subscriptions.md`) and ADR-0072.

> **An Installed Agent's account is read and signed out over ACP, once per Server.**
>
> - The Server reads which account an Installed Agent uses with ACP `auth/status` and follows `auth/status_update`, when the Agent advertises `auth.status`. The account is display only. Argo never decides sign-in from it, never logs it and never keys anything on its email.
> - The account belongs to the Installed Agent on the Server, not to a Project. This amends ADR-0004's "a sign-in belongs to one Agent and Project" for the account and Sign out. Sign-in prompts after `auth_required` stay per Agent and Project.
> - Sign out is ACP `logout`, offered only when `auth.logout` is advertised. Switching account is Sign out, then the Agent's own sign-in methods. Argo adds no switch method and runs no CLI login or logout itself.
> - Argo does not create or choose config directories. `CLAUDE_CONFIG_DIR` and `CODEX_HOME` stay ordinary Launch environment values that the person sets.
> - Usage limits are stored with the account snapshot they were read under. A changed snapshot drops that Agent's account readings and reads again. `agent.getUsage` names the account.
> - `auth/status` is unstable in ACP. Its use stays inside one Engine module until it is stable.
>
> Considered: vendor reads of identity (`claude auth status`, Codex `account/read`): rejected, both adapters report it over ACP. Argo-managed config directory per account: deferred, it splits Session history, and one account per Server covers the owner.

## UI that needs drawing

Options for Milad to pick. None is designed here.

- **A. Account section on the Agent's Settings page.** Above Environment: the label (such as "Claude Max") and the email or organization, then Sign out. When signed out: the Agent's sign-in methods. Each Server's Agents page shows its own account.
- **B. Account on the Agents list rows.** The account label as the row's second line, with Sign out and Sign in on the Agent's page (A).
- **C. Account in the Composer's usage detail.** A header line naming the account above the limits, linking to the Agent's page for Sign out.
- **D. Later, if two accounts on one Server are wanted: named accounts per Agent,** like MCP sign-ins (ADR-0065). Each is a config directory, and one is active. Not recommended now.

States to draw for A and B: signed in, signed out, unknown or not reported, sign-out pending, sign-out failed, and API key or gateway (label only, no email).

## Open questions for Milad

1. Do you want two accounts on one Server ever, or is one per Mac enough? This decides whether D or the config-directory work is needed.
2. Is it fine for Argo's Sign out to sign out the terminal `claude` and `codex` on that Mac too? That is what the adapters do.
3. Should the account show on the Agents list (B), only on the Agent's page (A), or also in the usage detail (C)?
4. Term: the glossary's **Account** is a Plugin sign-in. Should this be "Agent account", or another name?
5. Is it OK to amend ADR-0004 so the account and Sign out are per Agent per Server, not per Agent and Project?
6. Is depending on an unstable ACP method acceptable, given both installed adapters ship it and Zed gates it?
7. From a phone, Claude's subscription sign-in opens a browser on the Mac. Should the phone get the `/login` TUI method instead (the adapter offers it under `NO_BROWSER`)? This overlaps [mobile terminal sign-in](mobile-terminal-sign-in.md).

## Not verified

- Live behaviour. No login, logout or status command was run. Claims come from source and docs.
- Whether a second Codex app-server on the same `CODEX_HOME` sees a logout before its next request.
- The exact Keychain service name Claude Code uses per config directory. The docs say only that the entry is keyed to the directory.
- Delta's implementation.
