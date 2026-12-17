---
status: accepted
---

# Agents reach Servers through the desktop App's Pairing

ADR-0044 scopes Agent coordination to one Server. A desktop App can already hold Connections to other Servers through Pairing (ADR-0022 and ADR-0045). Extend coordination to those Servers by letting the local Engine forward a small set of Operations through the desktop App's existing authenticated Connections. Milad approved this amendment on 2026-12-04, and on 2026-12-08 approved giving `session.archive`, `session.unarchive` and `session.rename` the `server` id. On 2026-12-17 the owner approved carrying Follow-through across Servers (see Cross-Server follow-through).

## Operation interface

- `server.listPaired` returns the Server ids and names of paired Servers reachable through the local desktop App. The ids are the ones the destination Servers give their Screen links.
- `agent.list` and `project.list` accept an optional `server` id so the Caller can discover the destination’s Installed Agents and Projects.
- `session.list`, `session.new`, `session.prompt`, `session.feed`, `session.get`, `session.archive`, `session.unarchive`, and `session.rename` accept an optional `server` id. Omit it to use the local Server. Each supplied Project, Agent, and Session id belongs to the destination Server. Require an explicit Project for a remote Session start because the originating Session's Project does not supply a remote default; `session.list` lists across all Projects on the destination Server when `projectId` is omitted (#3216). A remote rename names its Session for the same reason. A remote archive is the Agent's archive of another Session: it is never the App's Checkout confirmation, so a Checkout with uncommitted work is kept.
- MCP and the CLI use their existing Operation discovery and run interfaces. The originating Tool call records the remote reply. A forwarded `session.new` returns the Session id once the destination admits creation. Agent installation, opening and the first Prompt continue on the destination. A forwarded `session.prompt` answers when the destination admits the Prompt. Read the destination Feed to follow the Turn. A timeout does not cancel remote work, and a dropped Connection never triggers an automatic retry of a write.

For example, run `argo run server.listPaired` and use the returned id to discover what the destination Server has.

```sh
argo run agent.list --params '{"server":"SERVER_ID"}'
argo run project.list --params '{"server":"SERVER_ID"}'
argo run session.new --params '{"server":"SERVER_ID","projectId":"PROJECT_ID","agent":"AGENT_ID","prompt":[{"type":"text","text":"Run the checks"}]}'
```

With MCP, use `operation_run` with the same Operation id and params.

## Caller and Connection

The local Engine authenticates the Caller's existing Session or CLI token and validates the Operation before forwarding. It selects the desktop App attached as the local Server Device. The App selects a held Connection by Server id and uses the Device Key it already holds. A missing App or Connection makes the remote call unavailable. Pairing, key storage, and revocation keep their existing rules.

The destination Engine accepts forwarded Operations only over an authenticated paired Connection. It represents the call as an Agent or CLI Caller without a local Session, using a distinct Caller kind for a forwarded Agent. It checks both the explicit forwarding allowlist and the Operation's usual policy. Calls requiring local Session context, a Permission request, or a person's action are refused in this first version. The destination owns Session lifecycle and target checks. A remote start creates a Session on that Server, and a remote prompt uses the Operation's Agent or CLI attribution. Follow-through crosses Servers as the next section describes; the `starter` Checkout still requires Sessions on one Server.

Each forwarded Operation executes entirely on the destination Server, using the same implementation as an App connected to it, such as a paired phone. For `session.new` on the Mac mini, the Mac mini's Engine resolves its own Installed Agents and their logins, its Projects and Checkouts, and applies its own Operation policies. It launches the Agent and performs git and disk work on the Mac mini. The originating Server authenticates and records the Tool call and relays the request and result. It never launches the destination Agent, transfers its credentials, or owns a copy of the Checkout.

This keeps the Device Key in the App's secure storage and keeps Session tokens on their originating Server. It also makes the desktop App a dependency for forwarding. Running independently of the desktop App would require a separate Pairing design.

## Cross-Server follow-through

A Session may pass `followThrough: true` to a forwarded `session.new` or `session.prompt`. The originating Engine reads the starter's running Turn, as it does locally, and forwards the starter Session id and that Turn id beside the Operation. The destination accepts a forwarded `session.prompt` with Follow-through only for a Session that the same starter started on it.

The destination records a Remote starter for the Turn that receives the Prompt: the Paired Device whose Connection forwarded it, the starter Session and its Turn. When that Turn ends, the destination offers the outcome (stop reason, error and an excerpt of the last Agent message, as ADR-0054 delivers locally) to that Paired Device's Connections only. The desktop App subscribes on each paired Connection, hands each outcome to its own Server, and acknowledges it to the destination once its own Server has stored it. The destination keeps an outcome until that acknowledgement.

Before forwarding, the originating Server records that the starter Turn delegated to that destination. The App hands each outcome over under the Server id of the Connection it holds, never one the destination claims. The originating Server stores an accepted outcome in the same transaction that checks the starter: an outcome for a Turn that did not delegate to that Server, a starter that is archived, or a Turn whose Follow-through is closed is dropped, still acknowledged so the destination stops offering it. A stored outcome joins the starter's queue as a delegated result through the same path as a local one, and the same revocation applies to it.

A dropped Connection loses nothing. The destination offers every unacknowledged outcome again when the App's Connection reopens, and the originating Server stores each outcome once by its destination Server id and record id, so an outcome handed over twice is queued once. While the desktop App is closed, outcomes wait on the destination. Only results cross Servers: a remote Started Session's Permission requests and questions stay on its own Server, as forwarded calls needing a person's action do. A destination that predates this capability does not announce it, and the App refuses Follow-through for it with a reason rather than forwarding a Prompt whose outcome would never return.

## Evidence required

Exercise the same path with two isolated Servers and a paired desktop App. Issue the request with a Session token over MCP on the first Server and confirm that the second Server lists the newly started Session. Give the destination a different Installed Agent and Project path. Compare forwarded discovery with the destination App’s reads and verify that the destination Agent opens in the destination Checkout. Cover CLI discovery and routing, disconnection and unpairing, and refusal of forwarded calls outside the supported policies. Use the existing App surfaces without adding UI. Cover Follow-through across the paired Connection: an outcome queued in the starter after the destination Turn ends, and one offered again after the App's Connection drops before acknowledging it, then queued once.
