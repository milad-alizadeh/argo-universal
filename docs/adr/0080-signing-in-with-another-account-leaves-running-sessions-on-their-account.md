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

## Owner amendment, 2026-12-21: a Session moves to the new account before its next Turn

Requested by the owner in the brief for this change, which asked that no Turn start on a process of the previous account.

Keeping a Session on its process kept it on the previous account for as long as it lived. After a switch from an account whose 5-hour window was spent, every Session started before the switch failed each later Turn with "You've hit your 5-hour limit" while the Usage detail showed the new account as available; only a reload moved each one.

- A Turn already running when the account changes still finishes on the process and the account it started with, so the switch interrupts no work.
- No Turn starts on a process started under the previous account. A Session idle at the switch, or once its running Turn ends, closes its Agent session there and loads it on a new process, which uses the account signed in next. The shared transcripts above are what let that new process resume it.
- A process started under the previous account stops once no Session uses it, so none outlives the switch.
- This replaces "A Session already running keeps the process and the account it started with" above. The rest stands.
