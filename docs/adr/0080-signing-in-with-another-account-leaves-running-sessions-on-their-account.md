# Signing in with another account leaves a Session on its account

ADR-0079 made a switch Sign out, then Sign in. Sign out is ACP `logout`, which clears the credential store a running process reads, so those Sessions can leave the account they started with. The owner wants another account on the same Server without interrupting them, and no account may read another account's Session history. The research is in `docs/research/multi-account-switching.md`.

## Decision

- **Sign in with another account** is an item in the Usage detail's Manage menu. It is offered when the Agent can keep a second account apart from one already running: Claude by `CLAUDE_CONFIG_DIR`, Codex by `CODEX_HOME`.
- Argo gives that sign-in a new account directory and points new Sessions at it. It does not call `logout`, and it does not stop a process a Session is using.
- **One transcript store per account.** Each account directory's transcript folder (Claude's `projects`) links to its account's own store, keyed by the vendor's account id (Claude's `oauthAccount.accountUuid`), never by email or organization. Signing in to the same account again reuses its store. Two accounts never share one: two personal accounts stay apart as a work and a personal account do. An Agent that names no account id (Codex) has no store: a new account directory keeps its own folder, and a folder an earlier Argo linked across Codex accounts stays linked, since its transcripts name no account to split them by.
- **The shared folder an earlier Argo made is split once, by copying.** Each transcript goes to the store of the account its first line (`session-owner`) names. One that names none, and the other entries in its project folder, go to the account of the directory that owns the real folder; for the Agent's own folder (`~/.claude/projects`), which an earlier Argo linked the first switch to, that is the account the Agent's own default is signed in to. The Agent's own folder stays as it was. Nothing is deleted: each real folder stays beside its new link as `projects.before-split`, and `stores/split.json` records every link before the split.
- **A Session stays on the account it started on.** It records its account directory, and every process it reopens on uses that directory, never the current one; when the Agent is signed in to that same account again in a newer directory, it uses the newer one. Accounts are compared by the vendor's id. A Session made before Sessions recorded it is found by the store that holds its transcript. Sessions of different accounts never share a process. Nothing moves a Session to another account by itself.
- **When that account cannot serve the Session**, signed out or out of usage, the Turn fails with a message that names the Session's account and the one the Agent is signed in to now, and says to sign in to the first again or wait for its limit.
- **Crossing accounts is a copy the person asks for.** "Continue in a copy on <account>", behind a confirmation that names both accounts, starts a new Session on the other account and leaves the original untouched. It is not built yet (#3322).
- **Showing the account.** The Agent page shows the account new Sessions use. A Session shows an account Pill only when its account differs from that one. Usage limits are the current account's only; a reading from a process on an earlier account, including a refused Turn's, is dropped, never combined.
- This amends ADR-0079 for this one action. Sign out stays ACP `logout` of the directory new Sessions use. It does not sign out a Session still on an earlier directory, nor the terminal program once that program and Argo no longer share a directory.
- A saved launch variable for the directory applies until this action. After it, new processes use the directory of the account just signed in to.
- An Agent with no such directory has no menu item. Signing out and signing in remains how its account changes, and that may still stop running Sessions.

## Considered options

- **Sign out, then sign in, in the same directory.** Rejected: logout clears the store the running process reads.
- **Share one transcript folder across every account** (this ADR's first version). Rejected: any account could read every other account's history.
- **Share transcripts per organization, and move a Session automatically within one.** Rejected: two personal accounts have no organization in common, yet their histories would still need keeping apart, and a move the person did not ask for hides which account runs the work.
- **Move Sessions to the new account after a switch** (PR #3320's first version). Rejected for the same reasons: it reads one account's transcript under another.
