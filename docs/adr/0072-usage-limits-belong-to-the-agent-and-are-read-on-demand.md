---
status: proposed
---

# Usage limits belong to the Agent and are read on demand

Usage limits used to be kept per Agent and Project and read only when a Session's connection opened or a Turn ran. A voice Agent could not answer "how much of my weekly limit is left?", and two Sessions ran into the Fable weekly window mid-task without warning.

## Decision

- **One set of Usage limits per Agent, global to the Server.** A Usage limit belongs to the account the Agent is signed in to on the Server's Device: one Claude account, one Codex account. Every Project and Session reads the same set. It is never split by Project, even though a Project switches its own MCP servers on ([ADR-0065](0065-argo-brokers-mcp-servers-and-projects-switch-them-on.md)): a Device does not sign one Agent in to two accounts.
- **The Server database holds the latest Usage limits.** It keeps one row per Agent: the limits for each model, their resets, and the `observedAt` of the reading. As with the Feed, the database is the source of truth: every read of the account writes to it, and the App and Operations always answer from it, so they answer instantly and survive a restart.
- **The Server polls only while a Turn of that Agent is running**, reading the account every 5 minutes at most, and reads it once more when the Turn ends.
- **Everything else is on demand.** The Server reads when the person or an Agent asks for usage through an Operation, and when the person opens the usage detail, such as the usage breakdown in the Composer, which fetches the latest reading right then. An on-demand read reuses a reading younger than 60 seconds.
- **An Operation waits for a due read; the App does not.** `agent.getUsage` waits up to 10 seconds for a read that is due, then answers from the database, with the older row and its `observedAt` if the read failed or timed out: an Agent choosing a model or answering a person needs the current number and cannot usefully call again later. The usage detail shows the stored row at once and updates in place when the fresh reading lands.
- **An account read needs no Session or Project.** Outside a Session, the Server starts the Agent's CLI with the Installed Agent's own launch environment.
- **A passed reset is served as a reset.** A limit whose `resetsAt` has passed is served with its capacity unknown and no measure, never as still exhausted.
- **No polling because an App is connected or open.** A phone stays connected almost all day, and polling for it would never stop.
- **Every answer carries its `observedAt`.** Usage moves outside Argo too, on claude.ai, the phone apps and Codex on other machines, so a reading can be stale, and readers must see its age.

## Considered options

- **Keep Usage limits per Agent and Project.** Rejected: the question names no Project, and the account is the same in every Project.
- **Keep Usage limits in memory only.** Rejected: a restart or a failed read would leave a blank where a dated last reading was known.
- **Poll every 5 minutes while an App is connected.** Rejected: the phone's connection would make it constant.
