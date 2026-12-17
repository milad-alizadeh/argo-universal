# An Agent account is read and signed out over ACP, once per Server

Argo showed no account and offered no sign-out, so switching one needed a terminal (#3017). This amends ADR-0004, which keys a sign-in by Agent and Project, and ADR-0072, which keeps Usage limits per Agent.

## Decision

- **The Server reads the Agent account with ACP `auth/status` and follows `auth/status_update`,** when the Agent advertises `auth.status`. The account is display only. Argo never decides sign-in from it, never logs it and never keys anything on its email.
- **The account belongs to the Installed Agent on the Server, not to a Project.** This amends ADR-0004's "a sign-in belongs to one Agent and Project" for the account, Sign out and a sign-in started in Settings. A sign-in prompt after `auth_required` stays per Agent and Project.
- **Each read runs on a connection of its own,** with the Installed Agent's launch environment and no Project. A `status_update` from another connection, which a Project may sign in its own way, only prompts that read.
- **Sign out is ACP `logout`,** offered only when `auth.logout` is advertised. Switching account is Sign out, then the Agent's own sign-in methods, except the Manage action in [ADR-0080](0080-signing-in-with-another-account-leaves-running-sessions-on-their-account.md): that one gives the new sign-in its own directory and leaves a running Session on the account it started with. Argo runs no CLI login or logout itself, except Codex's device code sign-in in [ADR-0083](0083-an-agent-sign-in-opens-on-the-device-that-asked.md).
- **Argo creates and chooses no config directories,** except the one [ADR-0080](0080-signing-in-with-another-account-leaves-running-sessions-on-their-account.md) gives a second account. `CLAUDE_CONFIG_DIR` and `CODEX_HOME` otherwise stay Launch environment values the person sets.
- **Usage limits are stored with the account they were read under.** A changed account drops that Agent's readings and reads again, and retires its pooled connections. Readings a connection opened under the earlier account reports are ignored. `agent.getUsage` names the account.
- **`auth/status` is unstable in ACP.** Its use stays in one Engine module until it is stable.

## Considered options

- **Vendor reads of identity** (`claude auth status`, Codex `account/read`). Rejected: both adapters report it over ACP.
- **An Argo-managed config directory per account.** Deferred for the ordinary account: it splits Session history, and one account per Server covers the owner. [ADR-0080](0080-signing-in-with-another-account-leaves-running-sessions-on-their-account.md) uses one only when the person signs in with another account, so a Session already running keeps its own.
- **One long-lived connection per Agent for the account.** Rejected: an Agent process can keep a sign-in that has since changed (ADR-0004, #2031).
