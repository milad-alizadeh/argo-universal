# Signing in with another account leaves a running Session on its account

ADR-0079 made a switch Sign out, then Sign in. Sign out is ACP `logout`, which clears the credential store a running process reads, so those Sessions can leave the account they started with. The owner wants another account on the same Server without interrupting them.

## Decision

- **Sign in with another account** is an item in the Usage detail's Manage menu. It is offered when the Agent can keep a second account apart from one already running: Claude by `CLAUDE_CONFIG_DIR`, Codex by `CODEX_HOME`.
- Argo gives that sign-in a new directory and points new processes at it. It does not call `logout`, and it does not stop a process a Session is using.
- The new directory shares the previous account's Session transcripts: Claude's `projects`, Codex's `sessions`. Before the first switch, the previous account is the directory the Agent's launch environment names (its saved variable over the login shell), or the Agent's own default. Without that sharing, a Session whose process restarts on the new account cannot resume, and the Agent answers "Resource not found".
- A Session already running keeps the process and the account it started with. A new Session uses the account signed in next. The person finishes that sign-in on the Agent's page.
- This amends ADR-0079 for this one action. Sign out stays ACP `logout` of the directory new Sessions use. It does not sign out a Session still on an earlier directory, nor the terminal program once that program and Argo no longer share a directory.
- A saved launch variable for the directory applies until this action. After it, new processes use the directory of the account just signed in to.
- An Agent with no such directory has no menu item. Signing out and signing in remains how its account changes, and that may still stop running Sessions.

## Considered options

- **Sign out, then sign in, in the same directory.** Rejected: logout clears the store the running process reads.
- **Leave a second account to a directory the person sets.** Rejected: that is already possible, and it is not a switch in the Manage menu.
