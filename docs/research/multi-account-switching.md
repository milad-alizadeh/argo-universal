# Multi-account switching: history, running Sessions, usage

Research date 2026-12-21. Sources are official docs fetched that day, Argo code in this worktree (cut from `731394391`), and a read-only look at this Mac's `~/.argo/agents/account-homes/claude-acp`. Anything not backed by a primary source is marked **unverified**. Product names are as the vendors write them.

## Recommendation

One design: **history belongs to the Agent account, a Session stays on the account it started with, and moving it is something the person does on purpose.**

1. **Scope transcripts per Agent account, not per org and not per Server.** Key a store by the account's id. Two homes signed in to the same account share one store (a re-sign-in loses nothing). Two accounts never share one, whether they are two personal accounts or a work org and a personal account. An org is not a boundary that helps: one person's work and personal accounts are different orgs, but two personal accounts are different accounts with no org at all, and both must stay apart. Record the org on the store for display only.
2. **A Session is pinned to its account.** Stamp the Session with its account store when it opens. While it runs, signing in to B changes nothing for it (ADR-0080 already says this). When its process restarts, Argo reopens it on A's home, never B's. This drops the auto-move in PR #3320.
3. **If A cannot serve the Session** (signed out, expired login, usage exhausted), **block with a plain message** that names A and B: "This Session belongs to <A label>. You are signed in to <B label>. Sign in to <A> to continue, or continue in a copy on <B>." Do not resume it on B silently. Today the failure is an opaque "Resource not found" (ADR-0080, Decision).
4. **Offer one explicit, user-chosen copy.** "Continue in a copy on B" makes a new Session on B seeded with a copy of the transcript, after a confirmation that names both accounts and says the conversation, tool output and any pasted secrets will be readable under B. The original stays on A, untouched. Claude Code already works this way: `/branch` and `--fork-session` copy a conversation into a new session id and leave the original intact ([Manage sessions](https://code.claude.com/docs/en/sessions)). Default is no copy.
5. **Show the account on every Session and on the Agent page.** The Agent page shows the account new Sessions use (label, plan, email, from ACP `auth/status`, display only, as ADR-0079 says). A Session shows a small account chip only when its account differs from the one new Sessions use, so the common case stays quiet and the mismatch is never hidden.
6. **Show usage per account only, never summed.** Usage limits stay "one set per account" (GLOSSARY, Usage limit), labelled with the account. A Session pinned to A reads A's windows, found by launching the reader with A's `CLAUDE_CONFIG_DIR`. The Agent page shows the account new Sessions use. Do not blend windows across accounts: they have different plans and reset times.
7. **Migrate by copy, per account, with the old store kept as a read-only backup, and never delete.** Details under "Splitting the shared projects folder".

This needs ADR changes: ADR-0080 ("The new directory shares the previous account's Session transcripts") is reversed by it. ADR-0079's "never keys anything on its email" still holds if the key is the vendor's account id, not the email, but reading that id is new (see Open questions). Ask before writing the ADR.

## What other tools do

| Tool | History scoped per account? | Continue a conversation under another account? | In-flight work on switch | Identity and usage shown |
| --- | --- | --- | --- | --- |
| **Claude Code** | Per config dir. Each `CLAUDE_CONFIG_DIR` "has its own settings, session history, and claude.ai login". Sessions are stored per project dir under `<config dir>/projects/`. | Resume reads whatever is in the current config dir. Nothing in the docs ties a transcript to an account, so the CLI will resume a copied transcript under any login (not documented either way: **unverified** as a guarantee). `/branch`, `--fork-session` copy. | `/logout` and `/login` are per config dir; a login lasting beyond expiry stops background sessions ("stops making progress if you have no other saved credential"). | `/status` shows login method, org and email; `claude auth status --text` shows when the login ends; `/usage` shows windows. |
| **Claude Desktop / claude.ai** | One account at a time. Conversations belong to the account (community reports; no official page found: **unverified**). | No. | Switching is sign out, sign in. Reports of the sidebar emptying after a switch are community issues only. | Account menu. Plan limits per account. |
| **ChatGPT apps** (OpenAI) | **Yes.** "Each account keeps its own chats, files, memory, settings, and subscriptions." | No. Nothing is shared or moved. | Not stated by the article. | Account picker with a check mark on web and mobile. |
| **Codex CLI** | Per `CODEX_HOME` (default `~/.codex`): credentials in `auth.json`, local sessions and history beside it. | Resume reads the current `CODEX_HOME`. Whether a rollout records its account: **unverified**. | `codex logout` clears the stored credentials. Docs do not cover running sessions. | Profile menu "to confirm the active account and workspace" (docs wording). |
| **Gemini CLI** | Per project: chats in `~/.gemini/tmp/<project_hash>/chats/`. **Not per account**, so a sign-in change keeps the same history. | Yes, trivially: history is not tied to the login. | Docs name no switch command; pick a method at start. | No account display documented. |
| **Cursor** | Local chat, rules and index are device and workspace data and persist across sign-out (forum answers, not official docs). A user reports Account A's agent memory loading under Account B and asks for isolation. | Effectively yes, by leaking (forum report). | Sign out, sign in. | Settings > Account. No primary source on usage display found. |
| **VS Code / GitHub Copilot** | Chat history is organised by **workspace**. Synced history is "tied to your personal GitHub account" and private by default. Local history is a local SQLite database. | Local: not stated. Synced: stays with the original account on GitHub. | Docs: sign out from the Accounts menu, sign in with the other. Accounts can also be chosen per workspace or profile. | Accounts menu in the Activity Bar. Copilot quota not checked. |
| **JetBrains AI** | Chat History list per IDE. Per-project vs per-account storage: **unverified**. | **Unverified.** | Log out in Settings > Tools > AI Assistant > Providers & API keys. | A quota progress bar in the JetBrains AI widget. |
| **Zed** | Zed sign-in is GitHub-only and unrelated to agents. External agents (Claude, Codex, Gemini) "own their authentication". Docs do not say history is scoped by account. | Not covered. | `/login` or the agent's own login/logout inside the thread. | Agent panel menu shows account rows behind `acp-beta` (see `docs/research/agent-accounts.md`). |
| **Warp** | Conversations sync to the cloud if "Store AI conversations in the cloud" is on; with sync off, "local conversation data is lost when you log out". | Not stated. | Log out, log in; some preferences carry over. | Settings > Account. |
| **Chrome profiles** | **Yes, by profile**: each has its own bookmarks, history and saved passwords. A new profile is not linked to an existing one, even with the same Google account. | No. Moving data is an explicit act. | Profiles run side by side. | Profile avatar in the window. |
| **Slack workspaces** | Per workspace; one app signs in to several and keeps all signed in. | Not applicable. | Both stay live; you switch focus. | Workspace icon and sidebar switcher. |

Two patterns stand out. Tools that take accounts seriously (ChatGPT, Chrome, Slack, Claude Code's own `CLAUDE_CONFIG_DIR`) keep data apart by default and move nothing unless asked. The tools that keep history on the device regardless of login (Cursor, Gemini CLI) are the ones with leak reports. Argo's shared `projects` link puts it in the second group.

## Evidence

### Claude Code

- Multiple accounts: "give each account its own configuration directory... Each directory has its own settings, session history, and claude.ai login or API key." [Authentication](https://code.claude.com/docs/en/authentication#log-in-with-multiple-accounts)
- Credentials follow the directory: with `CLAUDE_CONFIG_DIR`, `.credentials.json` lives there and the macOS Keychain entry is keyed to that directory. [Credential management](https://code.claude.com/docs/en/authentication#credential-management)
- Sessions are per project directory and stored at `~/.claude/projects/<project>/<session-id>.jsonl`. `--resume <id>` searches the current project, then every other project in the config dir. [Manage sessions](https://code.claude.com/docs/en/sessions#where-transcripts-are-stored)
- Transcripts are plaintext and can hold file contents, command output, pasted text, the system prompt and loaded CLAUDE.md. [Application data](https://code.claude.com/docs/en/claude-directory#application-data) This is why replaying a work transcript under a personal account is a real disclosure.
- Retention: transcripts older than `cleanupPeriodDays` (default 30) are deleted from the directory a process uses. [Cleaned up automatically](https://code.claude.com/docs/en/claude-directory#cleaned-up-automatically) A backup must not be a directory any Claude process points at.
- `file-history/<session>/` (checkpoint snapshots) lives in the config dir, not under `projects/`, so it is already per home and is not carried by Argo's symlink. Rewind on a Session resumed from another home has no snapshots (inferred from the table above, not tested).
- `/branch` and `--fork-session` copy a conversation to a new id and leave the original intact. [Branch a session](https://code.claude.com/docs/en/sessions#branch-a-session)
- Hosts that embed Claude Code can pin a project directory name with `CLAUDE_CODE_PROJECT_DIR_NAME` beside `CLAUDE_CONFIG_DIR`, "tenant A's data under `/srv/tenant-a`". The docs treat one config dir per tenant as the isolation unit. [Name the project directory yourself](https://code.claude.com/docs/en/sessions#name-the-project-directory-yourself)
- Org restriction exists at the policy level: `forceLoginOrgUUID` rejects a login to another org. [Restrict login](https://code.claude.com/docs/en/authentication#restrict-login-to-your-organization)
- Identity display: `/status` shows `Organization` and `Email` rows. [Anthropic profiles](https://code.claude.com/docs/en/authentication#anthropic-profiles-and-federation-credentials)

### Observed on this Mac (Claude Code 2.x, not documented: treat as unverified for other versions)

- Ten homes under `account-homes/claude-acp/`. Eight have `projects` as a symlink to `21e48961...`. Two have a real `projects` directory: `21e48961...` (262 entries) and `985ffe05...` (66 entries), so the "single shared store" is already two stores.
- Each home's `.claude.json` has `oauthAccount` with `accountUuid`, `organizationUuid`, `organizationName`, `emailAddress`. Across the ten homes there are **two** distinct account ids and two org ids: several homes are repeat sign-ins to the same account.
- 291 of 293 transcript files in `21e48961.../projects` begin with a `session-owner` entry holding `accountUuid` and `organizationUuid`. Both ids occur: the shared store already mixes two accounts' transcripts. This is the attribution key for migration.

### Argo today

- `shareTranscripts` creates the new home's `projects` as a symlink to the previous home's resolved `projects` ([account-home.ts:46-69](../../packages/engine/src/agents/account/account-home.ts)). The previous home is `current`, else the launch environment's directory, else `~/.claude`. For Codex the folder is `sessions` ([vendor.ts:59-76](../../packages/engine/src/agents/vendor.ts)).
- ADR-0080 chose sharing so a restarted Session "resumes" on the new account. That solved the resume failure by removing the account boundary.
- The Server's Session record keeps the ACP session id; nothing in the engine records which home a Session started on (search of `packages/engine/src` for `account-home` users found only `installed-agents.ts`). So attribution cannot come from Session records alone.
- GLOSSARY: "Usage limits belong to the account the Agent is signed in to"; ADR-0079 says the account is display only and never logged or keyed on its email.

### Other tools

- ChatGPT: [Use multiple accounts with account switching](https://help.openai.com/en/articles/20001068).
- Codex: [Authentication](https://learn.chatgpt.com/docs/auth) (`CODEX_HOME`, `auth.json`, `codex logout`); [Advanced config](https://learn.chatgpt.com/docs/config-file/config-advanced) (state under `CODEX_HOME`). The old `developers.openai.com/codex/...` URLs redirect here. `docs/authentication.md` in openai/codex is a pointer only.
- Gemini CLI: [Session management](https://github.com/google-gemini/gemini-cli/blob/main/docs/cli/session-management.md) (`~/.gemini/tmp/<project_hash>/chats/`, "Sessions are project-specific"); [Authentication](https://geminicli.com/docs/get-started/authentication/) (cached locally, no switch command). `GEMINI_CLI_HOME`: not found in the docs fetched, **unverified**.
- Zed: [External agents](https://zed.dev/docs/ai/external-agents) (agents own their auth; docs silent on accounts and history); [Authentication](https://zed.dev/docs/authentication) (GitHub sign-in, sign out from the profile menu). Codebase facts are in `docs/research/agent-accounts.md`.
- VS Code: [Chat sessions](https://code.visualstudio.com/docs/copilot/chat/chat-sessions) (history by workspace); [Session history](https://code.visualstudio.com/docs/agents/run/sessions/session-history) (synced sessions tied to a personal GitHub account, local SQLite); [Set up Copilot](https://code.visualstudio.com/docs/copilot/setup) (sign out then sign in; switch discussion surfaced by search). What local history does on a switch: **unverified**.
- JetBrains: [AI Assistant licensing](https://jetbrains.com/help/ai-assistant/licensing-and-subscriptions.html), [AI chat](https://www.jetbrains.com/help/ai-assistant/ai-chat.html), [2025.1.2 release notes](https://blog.jetbrains.com/ai/2025/04/jetbrains-ai-assistant-2025-1-2/) (quota progress bar).
- Cursor: official docs found only for sessions and account deletion ([Session management](https://cursor.com/docs/security/sessions)). Local-data behaviour is from forum threads: [Cross-account memory persists after logout](https://forum.cursor.com/t/cross-account-memory-and-repo-data-persist-after-logout-local-device/144906), [Switching accounts](https://forum.cursor.com/t/switching-accounts/162286). Treat as anecdotal.
- Warp: [Logging out and uninstalling](https://docs.warp.dev/support-and-community/troubleshooting-and-support/logging-out-and-uninstalling), [cloud conversations](https://docs.warp.dev/agents/local-agents/cloud-conversations).
- Claude Desktop: no official page on account switching was found. Community reports only: [claude-code#30565](https://github.com/anthropics/claude-code/issues/30565), [claudeissues #60544](https://claudeissues.com/issue/60544-desktop-app-switching-accounts-loses-all-conversations-and-sidebar-state). **Unverified.** The 3P [data storage page](https://claude.com/docs/third-party/claude-desktop/data-storage) covers third-party inference only.
- Chrome: [Manage Chrome with multiple profiles](https://support.google.com/chrome/answer/2364824). Slack: [Sign in to Slack](https://slack.com/help/articles/212681477).

## Why not the alternatives

- **Share everything (today).** Joins personal and work history, and replays one account's tool output under another. Also hides the problem: a Session "works" after a switch only because the boundary is gone.
- **Per org.** Two personal accounts have no shared org and still must not join. A single person can also have more than one org login. Account is the boundary the vendor's own `CLAUDE_CONFIG_DIR` guidance uses.
- **Auto-move running Sessions (PR #3320).** Moves a conversation and its tool output across accounts without consent, and changes whose quota a running Turn spends. No surveyed tool does this; ChatGPT, Chrome and Slack keep each account's data where it is.
- **Block with no way forward.** Safe but strands the work. The explicit copy keeps the person in control, matching `/branch`.

## Splitting the shared projects folder

Goal: every transcript ends up in the store of the account that wrote it, nothing is lost, and the old tree remains as a backup.

1. **Find the roots.** For the Agent, list homes under `account-homes/<agent>/`. A *root* is a home whose `projects` (Codex: `sessions`) is a real directory; the others are symlinks (use `lstat`). On this Mac that finds two roots. Do not assume `current`'s chain ends at one.
2. **Map homes to accounts.** For each home read `oauthAccount.accountUuid` from its `.claude.json`. Several homes map to one account. Homes with no login map to nothing.
3. **Attribute each transcript.** Read the first lines of `<project>/<session>.jsonl` for the `session-owner` entry and take its `accountUuid` (291 of 293 here). Transcripts without it (2 here, plus all pre-feature ones) are **unattributed**. Do not guess from file times. Leave them in the backup only, visible to no account, and offer a one-time "assign to an account" action that names the project and date.
4. **Copy, never move.** Create `account-homes/<agent>/stores/<accountUuid>/projects/`. For each attributed transcript copy `<project>/<session>.jsonl` and, if present, the sibling `<project>/<session>/` directory (subagents, tool-results, mcp-tasks). Preserve mtimes. Copy into a temp name, `fsync`, rename into place. Skip files already present with equal size and mtime so the step can re-run.
5. **Auto memory (`<project>/memory/`) cannot be attributed** (no owner stamp). Give it to no account by default. It stays in the backup; offer it per project. This is the one place history is lost from view until the person acts, chosen because it holds the model's notes about the person and the work and is as sensitive as a transcript.
6. **Verify.** Per store: count and total bytes match the source files attributed to it; sample a hash. Write `stores/<accountUuid>/.split-complete` only after that passes. A failed store is left as-is and the home keeps its old link.
7. **Repoint, atomically, only where idle.** For each home, create a new symlink to its account's store beside the old one, then `rename` over `projects`. Skip a home that a running Session's process uses (Argo knows its pooled processes, ADR-0079/0080). Those homes keep writing to the old root until their Sessions end. A second catch-up pass (same copy rules) runs when they are idle, then repoints them. This keeps a running Turn from writing into a tree that was just frozen.
8. **Keep the backup, read-only.** Leave both roots where they are. Once no home points at them, `chmod -R a-w` and add a `README` naming the date and that Argo no longer reads them. Never delete automatically. Because no process points at the backup after step 7, Claude Code's 30-day sweep never touches it.
9. **Stamp Sessions.** Add the account store to each Session record. Backfill from the transcript's `session-owner` entry using the ACP session id; leave unattributed Sessions without a stamp and show them as "account unknown" with the block-and-copy flow above.
10. **Stop creating links.** New sign-in: create the home, read its account id after login, create or reuse `stores/<accountUuid>/`, and link the home's `projects` to it. Same account, second home: same store. New account: new empty store. A Session whose account has no store on this Server is blocked, not resumed.

Codex: same shape with `sessions` and `CODEX_HOME`. Whether a Codex rollout records the account is **unverified**; treat every Codex transcript as unattributed until checked, and do not run the split for it automatically.

Rollback: restore each home's link to its old target (recorded in a `split.json` beside the stores). Nothing was moved, so rollback loses nothing, though Sessions started after the split exist only in their stores.

## Open questions

- Reading `accountUuid` from `.claude.json` and `session-owner` entries depends on Claude Code internals the docs do not promise. Prefer an ACP or SDK field if one appears: the SDK's `AccountInfo` has `email`, `organization`, `subscriptionType` (see `docs/research/agent-accounts.md`) but this research did not confirm an account id there. Without a stable id, fall back to one store per home, which is stricter, and treat "same account, second home" as two stores.
- Auto memory: whether to copy it to every account that has transcripts for the project. That re-joins them; this doc chooses not to.
- Whether the explicit copy should include `file-history` (checkpoints). Not needed to resume; left out.
- Cursor, Claude Desktop, JetBrains and VS Code local-history behaviours on a switch need a hands-on check; this doc only reports what the docs and reports say.
