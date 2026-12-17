# Argo is driven through one Operation registry, and Agents reach it with the `argo` CLI

This amends [ADR-0002](0002-a-local-server-owns-all-machine-work.md) and [ADR-0012](0012-only-human-typed-text-is-a-user-message.md) (owner, 2026-10-28, grilling #1275). The owner wants Agents to drive Argo: list Projects, start a Session, prompt one, read what it did, change Settings. Argo gives Agents no tools today: every Session opens with `mcpServers: []`, and the Server's 63 hand-written tRPC procedures are shaped for Apps. The worry was context: an MCP tool per thing Argo can do costs about 740 to 950 tokens per tool, every Turn, on Agents that don't defer tools (Gemini CLI, OpenCode, Zed), and tool choice gets worse past 30 to 50 tools ([research](../research/agent-tools-for-argo.md)).

PhotoCraft, an open-source Photoshop, has solved this: every menu item runs a command from one registry of 500+, and its UI, its CLI, a JSON control channel and an MCP server all share that registry. Its MCP server exposes `command_list` and `command_run`, not 500 tools. We copy it.

Owner amendment, 2026-10-29: Argo supplies MCP tools automatically when it opens a Session with Agent access. No Skill installation is required. This brings forward the MCP interface described below. PhotoCraft also exposes specialized tools alongside command discovery and execution; Argo starts with two tools to limit context use.

## Decision

- **One Operation registry.** An Operation is defined once, in `packages/contracts/src/operations`:
  - an id of a singular noun and a verb, such as `project.list`, `session.new` or `agent.install`;
  - a label, and a one-line description written for models;
  - Zod params and result;
  - its Operation tier and permission policy;
  - keywords it is also found by.

  The Server implements it. Every caller uses it: Apps, the CLI, and later MCP, Feed actions and voice mode. Copied from PhotoCraft's command registry.
- **The App runs through Operations too.** The registry generates the tRPC procedure for each Operation, named by its id, so the App, Agents and the CLI hit one code path, and the policy determines which callers may use each Operation. Two kinds of procedure stay hand-written:
  - consent, sign-in and presence, which are the user's alone: answering a Permission request or an Elicitation, marking a Session seen, choosing and granting Accounts, signing out, signing in to an Agent, acknowledging Notifications, and — added by [ADR-0045](0045-pairing-gives-every-device-its-own-key.md) (owner, 2026-10-30) — pairing and unpairing a Device, with the Local network access and keep-running-after-quit settings. Pairing is the clearest case this exception has: the whole protocol exists so that a Device is trusted only when the person at the Server Device allows it, so an Agent that could mint a Pairing Ticket or allow a registration would make that confirmation theatre, and one that could unpair could cut the owner off from their own Server. An Agent also runs inside a Session on a Server some Device was already trusted to reach, so letting it pair would let any paired Device pair another, which ADR-0022 forbids for the lost-phone reason. These have no tier, because there is no tier that would make them askable;
  - App plumbing: subscriptions, the Plugin wire, opening a Session for viewing, Blob upload and link previews.

  A CI check refuses a new hand-written tRPC mutation outside that list, so a new feature becomes an Operation first. Today's procedures move over in two steps: the first spec's Operations, then the rest.
- **Two Server procedures, copied from PhotoCraft's control channel.**
  - `operations.list` (its `engine.commands`) returns rows of id, label, description, params and result as JSON Schema generated from Zod, tier, policy, keywords, and `enabled` with `disabledReason` for the caller's scope. A filter matches id, label and keywords.
  - `operations.run` (its `engine.execute`) runs one Operation. It returns at once with what it started, such as a Turn's id; `wait` blocks until that settles, for at most 90 seconds, then answers "still running" with the id. Sessions and Turns are the long-running work, so there is no jobs system.
  - Both go over the Server's existing HTTP; we don't copy PhotoCraft's JSON lines over TCP.
- **Agents use the CLI.** `apps/cli` owns the `argo` binary:
  - `argo operations [filter] [--json]`;
  - `argo run <id> [--params '<json>'] [--wait]`;
  - `argo wait <id>`;
  - `argo server`, which starts the Supervisor; the desktop app spawns it;
  - `argo plugin validate|test`, as before.

  A bare `argo` prints help. The CLI finds the Server through `~/.argo/server.json`, and `apps/server` no longer owns a bin. An Agent's `argo` call shows in the Feed as an ordinary Tool call. Copied from `photocraft-cli`.
- **MCP uses the same registry and control client as the CLI.** `argo mcp` serves two tools over stdio: `operation_list` and `operation_run`. Discovery returns matching Operation descriptions, argument schemas, tiers and availability. Execution accepts an Operation id with params and optional wait, or a wait id alone to observe existing work. The tool definitions do not grow with the registry. Matching schemas and results enter context when requested. This does not eliminate all context use.
  MCP calls use a thirty-second observation budget, below Codex's default sixty-second tool deadline. The control API accepts shorter budgets up to ninety seconds. CLI calls retain the ninety-second default. A wait deadline returns the same native work id and does not cancel the Operation. See [Codex MCP settings](https://developers.openai.com/codex/mcp/).
- **Every Session gets `argo` by default.** The Server puts `argo` on each Agent's `PATH` and gives each Session its own token in `ARGO_TOKEN`, revoked when the Session closes. One Settings switch turns this off.
- **Sessions receive Argo tools automatically.** The Server supplies its stdio MCP launcher through ACP on Session creation and resume. Each MCP connection receives that Session's `ARGO_TOKEN` and Server location explicitly. Configuration discovery and sign-in receive no Argo MCP connection. The existing Agent access switch controls the CLI, token and MCP tools for new Sessions. Existing Sessions retain their access. Agents must honor ACP's client-supplied MCP servers to discover these tools.
  Its MCP server name includes the Session id so native Agent settings named `argo` cannot shadow its scoped connection.
- **Outside Agents can use optional CLI instructions.** PhotoCraft has the user register MCP by hand (`claude mcp add photocraft …`). Argo registers it for its own Sessions. The Settings button, "Add Argo to your Agents", optionally writes instructions for Agents run outside Argo:
  - a small Skill, `argo/SKILL.md`, to `~/.agents/skills` and `~/.claude/skills`, which Claude, Codex, Gemini CLI, OpenCode and Pi read;
  - a Codex prefix rule, `prefix_rule(pattern=["argo"], decision="allow")`, to `~/.codex/rules/argo.rules`. Codex's default sandbox blocks the shell from reaching localhost, so this rule lets only `argo` run outside it. Without it, Codex asks to rerun each blocked call.

  Nothing is written until the user presses it, and the user's repositories are never touched.
- **Every Operation declares its permission policy.** The registry uses `allow` for routine Operations, `ask` for Operations that require approval, `person-only` for authenticated App actions, and `archive` for archive's Checkout-dependent decision. Schedule Operations that change a Schedule use `ask-outside-project` to preserve their existing cross-Project confirmation; Schedule reads use `allow`, like every other read. The Operation tier still distinguishes reads and writes for transport and Plugin notifications. Discovery and execution use the declared policy. An approval request requires the calling Session's active Turn. Discovery marks always-ask Operations unavailable without such a Turn and identifies conditional policies.
- **Authentication identifies the caller.** A Session token names its Session. A control token authenticates the CLI without establishing personal intent. The App uses the existing Device authentication boundary. Pairing and Permission answers require an authenticated App action. ADR-0064 also permits guarded spoken allow-once and reject. Closing a Session's Agent connection is internal lifecycle work.
- **Routine coordination works across Projects on one Server.** A Session can start, list, read, prompt, rename, configure, cancel and reload eligible Sessions, and stop their Shells. A Session list still defaults to the caller's Project. A Session's lifecycle can reject a call. A Session cannot prompt itself. Argo puts no delegation depth, running Session or Prompt chain limit on it ([owner amendment, 2026-12-03](#agents-can-do-what-the-person-can)).
- **Session context clearing requires approval.** An authenticated App action can clear context directly. A Session token can request approval in an active Turn. The shared CLI token cannot approve the clear.
- **A Prompt has a sender.** This amends ADR-0012. A Prompt comes from the user, from another Session through `session.prompt`, or from a Plugin. The Feed stores the sender and draws "From ‹title›" for a Session's or a Plugin's Prompt. Only the user's is the user's own message. The receiving Agent gets each as an ordinary prompt.
- **Plugins declare Operations in their manifests.** Each entry in `contributes.operations` gives a name, tier and explicit `allow`, `ask` or `person-only` policy. Missing or invalid policies fail manifest validation. Core uses that policy for discovery and execution and checks the Plugin's Capabilities independently (ADR-0030). An Operation that needs a Project can select one by `projectId`, or take the caller's Project by default.
  - **A Plugin may declare Plugin instructions** (amended, owner-approved). `contributes.instructions` names a Markdown file beside `plugin.json`, at most 1,000 characters; manifest validation, `argo plugin validate` included, refuses a missing or longer file, and core reads it without running the Plugin. When `argo mcp` starts for a Session it reads them from the Server through the control client and sends them as the MCP server's `instructions`: the discovery line, then each installed, enabled Plugin's prose under its name, ordered by Plugin id. Every Session with Agent access gets them, unfiltered by Project. The two tools' descriptions do not grow with the registry, and nothing else does, so an Agent would otherwise have no way to learn when a Plugin's Operation applies. They are fixed for the life of the MCP connection, so a change reaches new and resumed Sessions. ADR-0053 adds core's own Argo instructions between the discovery line and the Plugins' prose.

## Considered options

- **Expose the tRPC router to Agents as it is.** Rejected: it is shaped for Apps, with subscriptions, per-Connection state and names such as `addRegistry` that mean nothing to a model.
- **MCP first, with one tool per Operation.** Rejected by the owner: on Agents that load every tool, 150 Operations would cost 50,000 to 140,000 tokens a Turn. Claude Code and Codex defer MCP tools; Gemini CLI, OpenCode and Zed don't.
- **MCP with `search`, `read` and `act` tools,** as Stripe ships. Rejected for now: CLI first, and when MCP comes PhotoCraft's single run tool is simpler, with tiers enforced by the Server.
- **MCP-over-ACP.** Rejected for now: a draft RFD that no Agent implements; Codex ACP refuses it.
- **Code mode,** where the Agent writes code against a typed client, as Cloudflare does. Rejected for now: only Codex and Pi have it built in, and Argo would need its own sandbox.
- **Write the Skill automatically, or a line in the Project's `AGENTS.md`.** Rejected: one writes into the user's dotfiles unasked, the other dirties every repository.
- **Open Codex's sandbox to loopback with its network proxy.** Rejected: it opens every local port, databases included, not just Argo's.
- **Let tiers apply to every caller.** Rejected: the App already confirms where it should, and asking twice is noise.
- **Consent as Operations flagged "user only".** Rejected: keeping them out of the registry means none can leak to an Agent by mistake.
- **A `prompt.submit` Hook that attaches on an Issue reference** (Plugin instructions). Rejected: whether to attach is the Agent's judgment.
- **Per-Prompt context blocks for Plugin prose** (Plugin instructions). Rejected: the prose belongs once per Session, not after every Prompt.
- **Plugin-shipped Skills written to disk** (Plugin instructions). Rejected: this ADR already rejects writing to dotfiles and repositories.
- **Per-Agent ACP system-prompt fields** (Plugin instructions). Rejected: they differ from Agent to Agent.
- **Limit it to the caller's delegation tree** (2026-10-31). Rejected by the owner: a Session that needs to reach another is not always the one that started it or was started by it, and making the tree the boundary would mean a Session had to be started by the right Session to be reachable, which is a shape the user never chose. The Project is the boundary everything else about a Session token already uses, and the Prompt chain, not the tree, is what bounded a cascade until the owner removed it on 2026-12-03.
- **Keep `confirm` and let a Session answer through its result instead** (2026-10-31). Not taken: a result reaches the Session above only when that Session asks for it, so nothing can be said while it is mid-Turn, and a Session cannot reach a sibling at all.
- **Bound the cascade by a per-pair quota rather than a chain** (2026-10-31). Rejected: a quota is spent by ordinary back-and-forth and needs something to reset it, while a chain is spent only by Prompts no user asked for.

## Archive and Checkout cleanup

Archive and Undo keep the Project's cleanup setting and the existing Undo window. A self archive still waits until its Turn finishes. Archive keeps the branch. When deleting a Checkout would discard edits, untracked files, or commits beyond a durable ref, the person must approve the inspected work. The App asks before sending that approval. An Agent requests approval in its calling Turn.

Deferred cleanup inspects the Checkout again. If Argo cannot establish recoverability or finds work beyond the approval, it keeps the Checkout, records a Feed Notice and leaves the Session archived. A restart checks recoverability again. In-memory approval expires at restart.

## Reviews under ADR-0061

Owner amendment, 2026-11-18 (#2373): [ADR-0061](0061-reviews-belong-to-the-engine-and-change-providers-own-remote-writes.md) adds Review as a fourth authenticated Prompt sender. Engine-created Reviewer Sessions use a separate Server-wide queue with at most two active runs. They cannot create further Sessions through Operations. (The delegation slots and Prompt chains this note kept were removed on 2026-12-03.) Argo Approval and withdrawal join the person-only consent exceptions. `change.merge` is confirm for an Agent and uses the guarded provider handler defined there.

## Conversations under ADR-0064

Owner amendment, 2026-11-18: [ADR-0064](0064-a-conversation-belongs-to-the-server-and-speaks-for-one-session.md) counts consent spoken in a Conversation as the person's own. The Engine applies a spoken allow-once or reject through the same hand-written procedure the App's click uses, and only when a spoken turn of the person's arrived after the voice announced that request. Answering a Permission request is still not an Operation, and always-allow is still a click. Ending a Conversation is an Operation the Session's Agent may run at the `act` tier, since it grants nothing. Since #2469, Agents and the CLI may also read the Voice settings and change what the next call speaks with and is told; ADR-0064 lists those Operations.

## Conditional approval for Plugin Operations

Amendment, 2026-11-21 (#2509, awaiting owner confirmation): an `ask` Plugin Operation may declare `askWhen`, naming one choice param and the values that still ask. A run with any other value runs as `allow` does, with no Permission request and no active Turn, so an idle Session can make it. Discovery reports the condition and keeps such an Operation enabled. `github.automationSet` asks only for `kind: merge`, because GitHub may merge the pull request at once; Auto-fix and Auto-archive only prompt or archive the Session and do not ask. Whether the person asked for the automation is not checked: an Agent may turn them on unprompted, as it may attach a pull request. A Session still acts only for itself.

## Always allow, and orchestration under the delegation limits

The delegation limits this section raises were removed on 2026-12-03; see [Agents can do what the person can](#agents-can-do-what-the-person-can).

Amendment, 2026-11-26 (awaiting owner confirmation). One Session orchestrating others was asked on every `session.schedulePrompt` into another Project, and could not steer, or start, Sessions while five it had started ran, so it fell back to scheduling Prompts.

- **Always allow, for the Schedule Operations only.** An Operation opts in with `alwaysAllowable: true` in the registry; only `session.schedulePrompt`, `session.manageSchedule`, `project.scheduleCreate`, `project.scheduleRunNow` and `project.scheduleManage` do, because they only ask when they reach into another Project and an orchestrator calls them over and over. Every other asking Operation (`agent.remove`, `session.clear`, `agent.setAccess`, `agent.installInstructions`, voice and Conversation settings, `session.savePlan`, every `confirm` tier) keeps asking every time, as do archive's Checkout approval and a Plugin Operation's own confirmation. The Permission request for an opted-in Operation offers Always allow beside Allow once and Deny, and its card states what the grant covers: Sessions started in the caller's Project running that Operation in the target Project. Choosing it records a grant keyed by the caller's Project, the Operation id and the target Project, kept in the database. A later call uses it only when all of these hold: the same three match; the calling Session's delegation chain begins in the grant's Project, so a Session another Project's Session started cannot use it; and the calling Session has an active Turn, as discovery already says of an Operation that asks. If the grant cannot be written, the failure is logged and the call runs as Allow once. Settings › Agent access lists the grants and revokes each after a confirmation, through the person-only `agent.listGrants` and `agent.revokeGrant`. Always allow is still a click, never a Spoken answer (ADR-0064).
- **Steering is not a start**, and **the running limit is ten, not five** (superseded 2026-12-03: there is no running limit or delegation depth now).
- **A Plugin Operation may act for a Session its caller started.** Plugins read `startedBySessionId`, and the GitHub Plugin acts for the caller's own Session or one the caller started, so an orchestrator can attach the pull request a started Session opened. Any other Session is still refused, which amends "A Session still acts only for itself" above.

## Agents can do what the person can

Owner amendment, 2026-12-03. Milad's decision: whenever he tells an Agent to do something and confirms it, the Agent should be able to do it without him doing extra steps. Argo's own limits on Agents that the person does not have go.

- **No delegation limits.** A Session may start and prompt Sessions at any depth, with any number of the Sessions it started running at once, and Sessions may prompt each other with no Prompt chain limit. The running Session limit of ten, the delegation depth of two and the Prompt chain of ten are deleted, not raised, as are the steering exemption and the reservation that held a starting Session's slot. This supersedes those parts of the 2026-11-18 Review note and of the 2026-11-26 amendment above. What still applies: an Operation's permission policy, a Session's lifecycle (an archived Session or a Subagent stays read-only), and a Session cannot prompt itself.
- **An Agent resumes a paused Prompt queue.** `session.resumeQueue` resumes a Session's paused Prompt queue, such as Resume delegated results after a Server restart, as the person's Resume button does. It is `act` and `allow`. The rest of `session.queue` stays `person-only`: editing and reordering rows belong to the App that holds them.

Proposed amendment, 2026-12-08 (pending Milad's approval, #3147): **Claude Code does not judge Argo's Operation tools; Argo's policy does.** Every Operation goes through the Argo MCP server's `operation_run` tool, so Claude Code's own approval and its auto-mode classifier saw one opaque tool and could deny an Operation Argo allows, such as `session.archive` on a finished Session. A Claude Session Argo launches now allows that Session's own `operation_run` and `operation_list`, and nothing else, through the Claude Agent's launch settings (`_meta.claudeCode.options.allowedTools` on `session/new` and `session/resume`). Each Operation's declared policy stays the only gate: an `ask` Operation still raises Argo's Permission request and needs the calling Session's active Turn, and a refusal still stops it. Other Agents ignore the setting. This is the in-Argo counterpart of the Codex allow rule `agent.installInstructions` writes for Agents run outside Argo.
