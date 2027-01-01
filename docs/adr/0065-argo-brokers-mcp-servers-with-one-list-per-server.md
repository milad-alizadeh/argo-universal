# Argo brokers MCP servers with one list per Server

Each Agent reads its own MCP configuration. Passing one list to all Agents can share setup, but it cannot enforce immediate revocation once an Agent holds the credential. Argo keeps one list on the Server and brokers every managed tool call, so the person connects a service once and Sessions in every Project can use it.

Amended by the owner on 2027-01-01: there is no per-Project setting or enablement, and each MCP server has one sign-in per Server. Before this, each Project switched on the servers its Sessions got.

This builds on [ADR-0036](0036-plugins-own-sign-in-and-argo-brokers-their-accounts.md), [ADR-0044](0044-argo-is-driven-through-one-operation-registry-and-the-argo-cli.md) and [ADR-0051](0051-secrets-live-in-each-oss-secret-store-and-a-sign-in-becomes-an-account.md). The [research note](../research/mcp-servers-for-every-agent.md) records the adapter findings and release checks.

## Decisions

- **The Server owns definitions and sign-ins.** Each managed MCP server has at most one MCP sign-in on a Server, and a second replaces the first. Argo never falls back to another. A server that needs no authentication has none. The database keeps sign-ins apart from their server, so more than one can return later without a migration.
- **Connecting is the grant, and it reaches every Project.** Once connected, a server is given to each Session that then opens or resumes on that Server, whatever its Project, with every tool its sign-in allows, including write tools. Settings says so before the person connects. Only the person can add, connect or disconnect a server, never an Agent. For a local command, approval shows the exact command, arguments and environment variable names. Vendor permissions and Agent prompts still apply.
- **The Server checks each call against what the Session was given.** A Session reaches only the servers it was given when it opened, under the sign-in each then had. The Agent sees each server by name. Remote Secrets stay on the Server, and Argo stops authenticated requests that redirect to a different origin. Argo starts local MCP processes on demand with each Session's working directory and configured environment, and stops them when the Session's access ends.
- **Agent access governs Argo Operations.** A Session can use managed MCP servers with Agent access off. The Argo MCP server remains distinct. Argo gives managed entries distinct names, such as `argo-sentry`, and leaves each Agent's native configuration and accounts alone. A service can appear in both lists. While the Server has a server to broker, each Session with Agent access off has its own Agent process, since a shared one could not prove which Session calls.
- **Revocation applies to new calls immediately.** Removing a server, or disconnecting or replacing its sign-in, blocks new calls under the old grant in every Session. Requests already sent may have taken effect. A Session picks up a newly connected server or a replacement account when it next opens or resumes. A changed URL or local command inherits no Secrets, and a well-known server's URL cannot be changed.
- **Argo owns OAuth for managed servers.** The browser and loopback callback run on the Server Device. Any paired Device can start a Connect, which opens that browser; the person finishes there, and every Device shows the account afterward (owner, 2027-01-01). Finishing on the paired Device itself needs the redirect to come back to it, which ADR-0036 leaves for later. Argo keeps and refreshes tokens using the OS secret store. A public Client ID Metadata Document may be hosted on the project domain. MCP sign-ins and Plugin Accounts have separate grants and sign-out.
- **A sign-in keeps its identity.** Argo shows the account the service itself names, and says so when it names none. Reconnecting as the same verified account restores the same sign-in, so open Sessions carry on. Any other account, or one Argo cannot verify, is a new sign-in, and Sessions opened under the old one stop until they resume. A Connect that fails, is declined or is cancelled leaves the connected account as it was. Routine refresh preserves the sign-in.
- **Disconnect deletes the tokens, then asks the service to revoke them.** The account stays visible so the person can reconnect it. Argo reports upstream revocation only when the service confirms it.
- **A failed server leaves the Session usable.** Argo reports the affected server and the reason it can confirm, and separately names each Agent that cannot use managed servers once that Agent has opened a Session since the Server started. Other available tools continue to work while the person retries or reconnects.

## First release

Settings lists the well-known servers with Connect, Sentry first. Custom HTTPS servers, pasted tokens and local commands exist as person-only Operations and have no page in Settings yet. Later work can add that page, package installation, explicit config import and registry refresh.

Before release, verify one real Sentry sign-in used from two Projects through Claude and Codex, including with Agent access off. Test consent, the loopback callback, the account shown, refresh, revocation and failure isolation. Also verify a custom HTTPS server with a pasted token and an installed local command. Add Gemini, Antigravity and pi as each is verified.

## Considered options

- **Pass the servers and their credentials directly to each Agent.** This would reuse ACP configuration with less Server code. Argo would give up control of credential refresh and could not reliably stop a running Session from making a new call after access is revoked.
- **Let each Project switch servers on.** This keeps a service away from Projects that have no use for it. It makes the person grant the same service again for every Project, and the owner chose one list instead.
- **Let each Project pick among several sign-ins for a server.** This would let one service serve work and personal identities, at the cost of a choice in every Project.
