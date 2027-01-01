# Argo

Argo is a cockpit for coding agents. It runs Sessions with any Agent from the ACP Registry and shows them on desktop, web, and phone.

## Places and processes

**Project**:
A registered git repository that Argo works in. One git common directory is one Project.
_Avoid_: Repo, workspace

**Projects folder**:
The folder on the Server Device where Argo puts a Project it clones or starts, `~/Argo` unless `ARGO_PROJECTS_DIR` names another. A Project added from a folder stays where it is.
_Avoid_: Workspace folder

**Server**:
The local program that owns Sessions, git work, and storage for its Server Device. It runs as a Supervisor and an Engine. It plays the role that ACP calls the Client.
_Avoid_: Daemon, backend, host

**Supervisor**:
The long-lived Server process that starts the Engine, restarts it when it fails, and tells Apps where the Server is.
_Avoid_: Parent, watchdog, launcher

**Engine**:
The Server process that runs storage, the Connections, and Sessions. The Supervisor can restart it without the Server going away.
_Avoid_: Worker, child, core

**Writer**:
The one queue in the Engine that writes Session updates, Turns, and Sessions to storage. Until a job commits, readers show its queued copy over the stored one.
_Avoid_: Write queue, persister, flusher

**Queued role**:
A part a Writer job plays in reads while it waits in the queue, such as the Session row or Feed rows it will write. A reader finds a role by what the job offers, never by its kind.
_Avoid_: Projection, job type

**App**:
A program that shows Argo to a person: the universal app on iOS, Android, and web, or the desktop app.
_Avoid_: Client (ACP uses that word for the Server), frontend

**Connection**:
The live link between an App and one Server. An App can hold one Connection to each of several Servers.
_Avoid_: Binding, socket

**Device**:
A computer or phone that runs an App.
_Avoid_: Client, machine (for a phone)

**Server Device**:
The Device that a Server runs on. Each Server has one.
_Avoid_: Host, host Device, Server machine

**Own Server**:
The Server that runs on the same Device as the App. The App reaches it without Pairing.

**Paired Server**:
A Server the App can reach through Pairing with another Device.

**Server scope**:
The Server a part of the App reads from and acts on.

**Looked-at Server**:
The Server currently selected for the App's Frame. The App can hold Connections to other Servers at the same time.

**Pairing**:
Giving a Device access to a Server that runs on another Device.
_Avoid_: Linking, enrolment, registration

**Paired Device**:
A Device whose App has access to a Server through Pairing. It is never that Server's Server Device.
_Avoid_: Remote Device, guest, client

Server Device and Paired Device describe a Device's relationship to one Server, not a kind of computer, so one Device can be both at once for different Servers: a laptop is the Server Device for its own Server and a Paired Device for the desktop's.

**Pairing Ticket**:
The short-lived, single-use code in a Server's QR that lets one Device start Pairing. The same code is six digits (two groups of three, `482-915`) for a Device with no camera to type. It is not the credential: the Device sends its own Device Key during Pairing and authenticates with that afterwards, and the ticket is spent.
_Avoid_: Pairing code (in code), token, invite, key

**Device Key**:
The long-term keypair an App makes for its Device and keeps in the platform's secure storage. Its public half is what a Server stores for a Paired Device, so unpairing that Device is one row deleted. A Device that cannot store one securely is refused rather than half-trusted.
_Avoid_: Client key, certificate, identity (for the key)

**Local network access**:
The Server Device-only setting, off by default, that lets a Server listen beyond `127.0.0.1` and advertise itself for discovery. Pairing is unavailable until it is on, and nothing turns it on as a side effect.
_Avoid_: Remote access (that reaches the internet), LAN mode, network sharing

**Issue**:
A work item in an Issue tracker that a Plugin draws, such as Linear or GitHub Issues. Argo has no Issues of its own.
_Avoid_: Ticket, task

## Operations

**Operation**:
A named thing Argo can do, such as listing Projects or starting a Session, defined once with typed arguments, a tier and a permission policy. Agents, the command line and Apps all call the same Operation.
_Avoid_: Command (a Slash command or a shell command), tool, action, capability

**Caller**:
Who an Operation runs for, with the scope it may act within: an Agent in its Session, the command line, or the person at an App. A person's tap on a Plugin page calls as that person, scoped to the page's Project and Session.
_Avoid_: Actor, principal, user (for an Agent)

**Operation tier**:
An Operation's read or write classification. Its permission policy determines whether a caller can run it, must ask, or must use an authenticated App action.
_Avoid_: Permission level, risk level

**Screen link**:
A typed link to a Screen on one Server, such as `argo://open/<Server id>/session/<Session id>`, or `/open/...` on the web's own origin. It names a destination by stable ids, never by an address of the App's routes, and only navigates: it never prompts, pairs, grants access or runs an Operation. The `app.open` Operation sends a destination to the one desktop App on the Server Device and answers `delivered` or `not_opened`; `delivered` never claims the Screen opened.
_Avoid_: Deep link (for the typed form), URL scheme, route

**App Shortcut**:
An action Argo offers to iOS without any setup, so the Action button, Shortcuts and Siri can run it. Start Conversation opens New Session with its usual Server, Project and Agent, and presses its voice button as the person would. Start Session takes a Prompt as text, optional files and an optional Project name from Shortcuts, and New Session sends them as the first Prompt in that Project, or in the one this Device last started a Session in. Argo records and transcribes nothing for it; earlier Shortcuts actions do. Each only opens the App: nothing runs in the background, and a locked iPhone asks to be unlocked first.
_Avoid_: Shortcut (alone), intent, Siri shortcut

**Apple Handoff**:
The place an App is showing on one Server, offered to the person's other Apple Devices so they can pick up there: between an iPhone or iPad and a Mac, in either direction. It carries the place only, never unsent text. It is not a Screen link, and not a Session's **Handoff**.
_Avoid_: Handoff (alone)

**Operation work**:
What an Operation started that its caller can wait for by a wait id: a Session opening, a Turn, or the Operation's own Tool call. A wait gives up after ninety seconds and never stops the work.
_Avoid_: Job, task

**Session directory**:
The Sessions an Operation can see, read the way the Operations that act on them read them: the stored row with the Writer's queued changes over it, and a Session that is still opening. A Session caller's scope and the Operations themselves read the same directory, so they never disagree about which Sessions exist.
_Avoid_: Session registry, Session lookup

**Session work source**:
Where an Operation reads and watches its Operation work: a Session opening, a Turn, or an Operation's Tool call, read again on each change.
_Avoid_: Work store, work tracker

**Open Sessions**:
The Engine's live Sessions, keyed by Session id. A Session command reaches a Session only through them, and a Session they no longer hold is not found.
_Avoid_: Session registry, active Sessions

**Ready Session**:
An open Session that accepts Session commands now. Its statechart says so with a tag; nothing outside the statechart reads its state names.
_Avoid_: Idle Session, live Session (for this)

## Plugins

**Plugin**:
A folder the Server loads that adds nav items, pages, Settings sections or Slot content to Argo. Argo's own Issue tracker and Atlas are Plugins.
_Avoid_: Extension, add-on, mod

**Argo instructions**:
Prose core gives every Session's Agent, once per Session, through Argo's MCP server, before any Plugin instructions. It tells the Agent how to work in Argo, such as keeping a Todo list.
_Avoid_: Core prompt, system prompt

**Plugin instructions**:
Prose a Plugin gives every Session's Agent, once per Session, through Argo's MCP server. A Plugin declares it in `contributes.instructions`, a Markdown file beside `plugin.json`, and it tells the Agent when the Plugin's Operations apply.
_Avoid_: Plugin prompt, system prompt

**Plugin host**:
The Server process that runs Plugin code, each Plugin in its own worker thread with no Node; a Plugin reaches the machine only through its `argo` object. Apps never run Plugin code.
_Avoid_: Extension host, sandbox

**Plugin API**:
The `argo` object a Plugin's `register` receives: its calls to files, processes, the network, storage, secrets, settings and Accounts, its OAuth redirect, and its pages, Slots, Hooks, Queries and background pass. `@argo/plugin-kit` exports its type as `Argo`.
_Avoid_: SDK, host API, `api`

**Hook**:
A Plugin function on a core event, such as `prompt.submit` or `tool.check`. Hooks on one event form a chain: each passes the event on, rewrites it, or answers for core.
_Avoid_: Listener, interceptor, middleware

**Slot**:
A named, versioned place in a core page that Plugins fill, such as Project details. Each Plugin adds its own content; Argo decides where it goes and how much fits, and Plugins never change Argo's or each other's. A Slot takes either a page of kit components or items of a fixed shape that Argo draws, such as a Session row's meta items, asked for once per list.
_Avoid_: Contribution point, hook, outlet

**Plugin tree**:
The kit components a Plugin's Render answers for one page or Slot, as a value the App fetches, keeps and draws. Everything drawn inside it is the Plugin's, so its Actions cannot claim Argo's reserved shortcuts. The App keeps a page's last one in memory and draws it while the page is fetched again. See ADR-0050.
_Avoid_: Wire tree, Plugin UI

**Last good items**:
The items a Plugin last answered for each context of an items Slot, kept by the Engine across change signals and restarts. While the Plugin's answer is late, fails or it is not running yet, a list draws these instead, so a Session row keeps its pull requests; a late answer that lands after all replaces them. They are dropped when the Plugin is turned off or removed.
_Avoid_: Cached items, stale items

**Replaceable Slot**:
A Slot placed around a core component, a Tool call or a message in the Feed. A Plugin reaches one only through its `ui.render` Hook and may pass it through, change its props or draw its own; core draws its own when the Plugin's tree is refused.
_Avoid_: Override, component override

**Plugin wire version**:
The one version of the Plugin wire that an App reports when it connects. The Server sends Plugin trees only to an App at or above the minimum; an older App sees "Update Argo" in place of Plugin pages and Slots, and core's own component in Replaceable Slots. See ADR-0034.
_Avoid_: Kit component version, kit version, protocol version

**Page path**:
The path a Plugin defines one of its pages at, with `argo.pages.define`, and the same path its `navigate` Action opens. It never holds the App's route: the App finds the nav item the page sits under and builds the route itself.
_Avoid_: App path, route (for what a Plugin writes)

**Page address**:
What names one drawing of a Plugin page: the Plugin, the Page path, the Page state and the Project or Session it opened for. The App keeps one Plugin tree per Page address, so two addresses never share a tree.
_Avoid_: Query key, cache key, URL

**Stale mark**:
The Server telling every connected App that a Plugin's pages may have changed: all of them when a new worker of the Plugin runs, or the Page addresses that read a Query whose answer changed, which a write finds by reading the held Queries again. A write that changes no answer sends none, except to pages whose draws read nothing core can compare. An App asks again for the marked pages it shows, and asks for the rest when they are next opened.
_Avoid_: Invalidation, refresh event, push update

**Loader**:
The read half of a Plugin page or Slot: it runs on the Server, takes the page's path, Page state and context, and answers the data the page draws from. It never writes.
_Avoid_: Fetcher, data hook, `useData`

**Live page**:
A Plugin page whose Loader answers over time, such as a log tail. The App follows it while it is on screen and draws each new answer as it comes; leaving the page ends the Loader. Stale marks and a page's clock do not draw it again.
_Avoid_: Streaming view, push page

**Render**:
The draw half of a Plugin page or Slot: a pure function from the Loader's answer to a Plugin tree, with no hooks and no state.
_Avoid_: View (a view per Connection no longer exists), component, template

**Page state**:
What one open Plugin page must remember to draw differently, such as a tab, a range or a page size. The page declares it with defaults, the App keeps it, and it is part of the page's address.
_Avoid_: Local state, `useState`, params (for what the App keeps)

**Draft**:
A Plugin page drawn from canned data so its author can review the design in the App before the page reads real data. It shows every state the page can be in and may carry Variants. A Draft never ships.
_Avoid_: Preview, mockup, prototype, gallery

**Variant**:
One of several structurally different designs for a region of a Draft, which the author switches between in the App and picks from. Picks may mix regions from different Variants.
_Avoid_: Option, alternative, theme

**Component event**:
A named handler prop on a kit component, such as `onPress`. In a Plugin tree it holds a value, never a function: a navigation, a Page state change, or an Operation with its arguments.
_Avoid_: Interaction, action (Action is a kit component), handler

**Board**:
A kit component of columns of cards that a person moves between columns, by drag or from a card's menu. Each card names the columns it may move to, and a move fills an Operation call with the card and its new column. The kit draws a Board's columns as a List's lanes, so "lane" is the kit's word inside and "column" the Plugin's.
_Avoid_: Kanban, lanes (for the Plugin's columns)

**SessionRow**:
A kit component that draws one of the App's own Sessions as its row in the Sessions list, from the live Session. A Plugin sends only the Session's id, and needs `sessions:read`; it opens the Session when pressed. The Feed draws the Sessions its Agent started with it too. A Session the App does not list draws nothing. Not the Session row Slot, which adds items to the list's own rows.
_Avoid_: Session card, attached Session row

**Capability**:
Something a Plugin's manifest says it needs, such as running `gh` or reaching `api.github.com`. Without any, a Plugin's calls to the machine can only read Projects and use the Plugin's own data.
_Avoid_: Permission (that is the Agent's Permission request), scope, entitlement

**Grant**:
The answer, from the user or from Argo for a first-party Plugin, about a Capability or about one Plugin's use of one Account: allowed or refused. Unset means nobody has been asked, and the first use asks. The user can remove a single Grant.
_Avoid_: Approval, permission

**Query**:
A read a Plugin describes as a value instead of making, which Argo performs, keys by its normalised form and refreshes on a clock Argo owns. It is the one place Argo keeps a Plugin's reads; a write makes them due.
_Avoid_: Descriptor, query key, request object

**Named read**:
A Query that is the Plugin's own read, defined once by name and asked for with args, for a read that combines several calls. Argo keeps its answer and runs it again when it is due, so it may only read.
_Avoid_: Cached function, custom query, memo

**Call origin**:
What a Plugin's `argo` call runs for: the draw, the Operation run or the Project whose code made it, as the event that started that code said. Argo decides from it which Project and Account the call reaches and whether it reaches the Server Device. A named read runs for its Project alone.
_Avoid_: Call context, call scope, caller

**Query holder**:
What keeps a Query's answer wanted: a Page address whose last draw read it. A Background pass holds nothing and reads fresh. A changed answer marks the Page addresses holding it stale.
_Avoid_: Subscriber, owner, registration

**Background pass**:
One run of a Plugin's declared background entry on its interval, for one Project: its Loader runs and its answer is discarded. It may set its own nav badge; it draws nothing and never raises a Notification.
_Avoid_: Job, cron, tick

**Watch**:
One run of a Plugin's declared watch entry on its interval, for one Project, whether or not an App is open. Unlike a Background pass it may act: it reads, and it may prompt or archive the Project's Sessions within the Capabilities its manifest declares.
_Avoid_: Watcher, poller, Background pass (for one that acts)

**Nav badge**:
The count a Plugin puts on one of its own nav items with `argo.nav.badge(id, count)`; zero clears it. It belongs to the whole Plugin, not to a Project, so the Plugin sets the total it wants shown.
_Avoid_: Nav count, badge count, unread count

**Borrow**:
One Plugin using an Account another Plugin provides. Argo checks the Grant, asks the providing Plugin for a fresh token and sets the header; the borrowing Plugin never sees the token, and the header never leaves the Account's host.
_Avoid_: Share, delegate, proxy

**Plugin icon**:
The icon `plugin.json` names for a Plugin, drawn in its rail tile, drawer row and Settings row. It is SF and Material symbol names, which every Plugin gives, and optionally `icon.svg`, an SVG file of the Plugin's own that the Server makes one colour and the rail and drawer draw in Argo's tint (ADR-0058). A brand logo in colour belongs to the Plugin's sign-in, not here.
_Avoid_: Plugin logo, app icon

**Account**:
A sign-in one Plugin provides and other Plugins borrow, named by the API host its token opens, such as `api.linear.app`, rather than by the button that gets it. CircleCI and GitHub are separate Accounts though both sign in with GitHub. A Plugin asks Argo for an Account, and the user approves each Plugin once per Account. See ADR-0036.
_Avoid_: Login, credential, identity, Tracker, Integration

**Secret**:
A private value, such as a token or an OAuth client secret, that Argo keeps for a Plugin or for the person. See ADR-0051.
_Avoid_: Credential, password, Keychain item

**OAuth flow**:
The kit's ready-made sign-in for a service that signs in with OAuth: the Plugin names the service's authorize and token URLs, its client ID and the Account's host, and the flow opens the browser, waits for the person, keeps the token and adds the Account. It holds where the sign-in stands, such as waiting or failed, for the Plugin's sign-in page to draw, and a sign-in started can be cancelled. It runs on the Server Device only.
_Avoid_: OAuth helper, login flow, auth handler

**Token paste**:
The kit's ready-made sign-in for a service that takes a personal API token: the Plugin names the Account's host, the header the token goes in and a check that names whose token it is, and the kit draws the field, checks a pasted token, keeps it and adds the Account. A refused token is shown beside the field. It runs on any Device.
_Avoid_: API key login, token form, manual token

## Agents and Sessions

**Agent**:
A coding agent program that Argo drives, such as Claude or Codex. The Agents page lists the Installed ones with the Registry below them. The word has a second sense, below.
_Avoid_: Harness, provider, vendor, model

**Session**:
One line of work with one Agent: its Prompts, Turns and Feed, with an Argo id and the Agent's own session id. An App names a Session by its Server and its id.
_Avoid_: Chat, thread, Conversation (that is the spoken feature)

**Unarchive**:
An archived Session brought back so it can be prompted, with its Checkout.
_Avoid_: Undo

**Empty Session**:
A Session that New Session opened in the Project's main checkout and no prompt has reached yet. It is not listed, and leaving New Session discards it.
_Avoid_: Draft Session, pending Session

**Agent**:
A Session that another Session's Agent started over ACP to do delegated work. Only that parent drives it: it takes no prompt from the person, and it is shown in its parent's Workbench and Inspector, never as a row in the Sessions list. This is the second sense of the word and not the one above: that Agent is a program Argo runs, this one is a Session. The owner dropped Subagent on 2026-10-21 and coined no second name, so which sense is meant is read from the sentence, and a doc that would be ambiguous says so; the code still says `Subagent` and `parentSessionId`. The owner split off Started Session on 2026-11-10.
_Avoid_: Subagent, child agent, task agent

**Agent role**:
What an Agent (the second sense) is for: Explore, Plan, Implement, Review, Test or General. Its parent's Agent declares it through `session.declareSubagentRole` before the spawn, since most Agents' spawn tools cannot carry one; a role the Agent itself reports counts only when none was declared, and an Agent with neither is General. Argo draws each role with its own mark, in its own colour, in the Feed and the Agents list.
_Avoid_: Agent type, subagent type

**Workflow**:
A named run of agents in phases that a Session's Agent starts in the background, as Claude Code's dynamic workflows do. Its agents are not Sessions and have no Feed; the Agents list shows the Workflow as a parent row, its phases as the step bar and its agents nested under it, and each agent counts as one of the Session's Agents. The Server stores each Workflow with its Session and loses one still running when a new Agent connection opens.
_Avoid_: Background task (that is a Shell), job, pipeline

**Agent account**:
The account an Installed Agent is signed in to on one Server, as the Agent reports it over ACP: a label such as "Claude Max", and the email or organization when it gives them. Each Server has its own. Signing in with another account changes the account new Sessions use. A Session stays on the account it started on, even when its process restarts, and shows an account Pill when that differs from the account new Sessions use. Each account keeps its own Session history; no account reads another's. It is not an **Account**, which is a Plugin sign-in. See ADR-0079 and ADR-0080.
_Avoid_: Account (alone, in docs and messages; the Agent page's section title may read Account), login, subscription, profile

**Usage limit**:
One limit on the plan an Agent is signed in with, such as Claude's 5-hour or weekly window, read from what the Agent reports. Each says how much is used, when it resets and whether it is exhausted; a number the Agent did not report is unknown, never zero. Usage limits belong to the account the Agent is signed in to on the Server's Device, so the Server keeps one set for each Agent, and every Project and Session reads the same one. The shape follows Copilot's quota observations.
_Avoid_: Quota, rate limit, plan limit, subscription usage

**Handoff**:
Continuing a Session's work in a fresh Session, on the same Agent or another Installed Agent, in the same Checkout. The new Session is a Started Session of the old one, and the old Session's Feed gains a row that opens it. When the old Session's Agent can still run a Turn, it writes a summary and the new Agent reads that; when its Usage limit is spent, Argo writes a transcript of the whole Session from the Feed instead, which uses more of the new Agent's limit. Opened from the Session menu, the Composer's Usage detail, or the Feed's Notice when a limit is reached.
_Avoid_: Switch provider, transfer, fork, Apple Handoff

**Started Session**:
A Session that another Session started through an Operation, such as `session.create`. It is a full Session: the person, its starter or any other Session can prompt it. It is listed nested under its starter in the Sessions list, and it is not one of the starter's Agents, so it is never in the Workbench or Inspector. The code calls the link `startedBySessionId`. It runs in a new worktree, in the main checkout, or, when its starter passes the `starter` Checkout, in its starter's own Checkout, which it borrows and never owns (ADR-0008).
_Avoid_: Agent, Subagent, child Session, delegated Session

**Follow-through**:
A starter's opt-in, for one delegated Prompt, to have the outcome of the Turn that receives it queued back in the starter as a delegated result (ADR-0054). Stop, archive and an explicit close revoke it. It crosses Servers when the Started Session runs on a Paired Server: the destination keeps a **Remote starter** for that Turn and the desktop App carries the outcome home (ADR-0071).
_Avoid_: Callback, subscription, watch

**Remote starter**:
The record a Server keeps of a Session on another Server that started or prompted one of its Sessions with Follow-through: the Paired Device whose Connection carried the Prompt, the starter Session and the starter's Turn. It holds each outcome until that Device's App acknowledges it.
_Avoid_: Remote parent, origin Session

**Background Task**:
A command an Agent started in the background, which keeps running while the Turn goes on. The owner renamed Shell to Background Task on 2026-11-02; the code still says `Shell`. It is never a Run or a Terminal.
_Avoid_: Shell, terminal (that is a Terminal), process

**Goal**:
An objective that the Agent keeps working toward across Turns, starting the next Turn itself until the Goal is met.
_Avoid_: Target, loop

**Schedule**:
A cadence and a Prompt attached to one Session, which each occurrence sends into that Session. One made as a task in Scheduled creates its Session when saved and is listed there; one made inside a Session is not (ADR-0067).
_Avoid_: Project Schedule, Session follow-up, scheduled run

**Checkout**:
The git working tree that a Session runs in: its own worktree, or the Project's main checkout.
_Avoid_: Workspace, worktree (when the main checkout is also possible)

**Checkout choice**:
The Checkout a Project's new Sessions take, set in the Project's settings: a new worktree from a base branch, or the main checkout. A `session.new` that names no Checkout takes it, and only a Session the person starts saves its own Checkout as the new choice.

**Run Configuration**:
A named way to run a Project's own app, such as its dev server, that the Project checks in for every Checkout to use. A group of Run Configurations starts and stops together.
_Avoid_: Launch config, launch.json, task, script, profile

**Run**:
One live instance of a Run Configuration in one Checkout, shown as a Terminal. Every Session on that Checkout sees the same Run.
_Avoid_: Dev server, process, job, Background Task

**Terminal**:
An interactive terminal that runs in a Checkout on the Server Device: a Run's own, or a shell a person opened. Each one is an Inspector tab.
_Avoid_: Shell (that was the old name for a Background Task), console, PTY

**Simulator**:
A device Argo's Server Device runs for a Checkout's app, shown as an Inspector tab or a phone's full-screen view: an iOS Simulator today, iPhone or iPad. Shutting a Simulator down is never a Run's Stop. A person's touch takes input from the Agent until they hand it back.
_Avoid_: Emulator, preview pane, device (alone), simulator toggle

**Simulator Pool**:
The Simulator devices the Engine made, each lent to at most one Checkout at a time and cleared when its lease ends (ADR-0074). A lease ends when its Session is archived, its app Run stops, no open Session uses its Checkout, or it sits idle; at the cap, the stalest idle lease is taken over. Agents lease a device from it, never make their own, and never ask the person about Simulators.
_Avoid_: Spare simulators, device farm

**Outside Simulator**:
A booted Simulator on the Server Device that the Simulator Pool does not own: one a person booted, or one a repository's own Simulator tooling booted. Argo counts it against the Mac's cap of Simulators in use and names it in the device list and in a refused lease, and never boots, shuts down or deletes one by itself; only a person shuts one down.
_Avoid_: Foreign simulator, external device, rogue simulator

**Change**:
One line of work in a Session, named by its branch, at one of five stages: Working, Branch, Open, Merged or Closed. A Session can have several at once.
_Avoid_: PR, pull request, diff, branch (for the work)

**Reviewer**:
A repository definition of what to examine in a Change and whether to return Findings or a Score.
_Avoid_: Review Agent (for the definition), review prompt

**Reviewer run**:
One execution of a Reviewer for one Review, represented by a Started Session.
_Avoid_: Review (for one run), Subagent

**Review**:
The Reviewer runs and their results for one Change at one head commit. A later Review keeps the earlier one as history.
_Avoid_: GitHub review (for Argo’s Review), report

**Finding**:
A located problem from a Reviewer run, with a severity and an open, resolved or dismissed state. An open high Finding blocks readiness.
_Avoid_: Comment (for an Argo Finding), issue

**Score**:
A Reviewer run’s bounded assessment of a Change, with a reason and a direction that says whether higher or lower is better.
_Avoid_: Rating, grade

**Check**:
A code host’s reported result for a commit. An unknown Check is not a passed Check.
_Avoid_: Test (for every Check), CI status

**Argo Approval**:
A person’s consent to merge one Change at one head commit. It is separate from a GitHub review and clears when the head changes.
_Avoid_: Approval (without Argo when ambiguous), Agent approval

**Stage**:
How far a Change has come: Working, Branch, Open, Merged or Closed. A draft or a conflict describes an Open Change; it is not a Stage of its own.
_Avoid_: Status, state

**PR association**:
A Plugin's own record that a Session produced one pull request, named by its repository and number. It survives a branch switch and a Server restart until detached, and it makes the pull request a Change in that Session.
_Avoid_: PR link, attachment

**Auto-fix**:
A person's choice, per PR association, that the Session's Agent is prompted to fix each new failed Check run, review comment or merge conflict on that pull request; a re-run that fails again is new. One Prompt lists everything new on a head commit at the time it is read; a failed Check is prompted as soon as it fails, without waiting for the other Checks, so Checks that fail at different times come in separate Prompts. When CI is still red on a head it already prompted about and the Session has been idle for 30 minutes, it prompts again to go on and push. A push, a close, or turning it off withdraws a Prompt that has not started. It is off until turned on.
_Avoid_: Babysit, watch, auto-repair

**Auto-merge**:
The code host's own promise to merge an Open pull request once its required Checks and reviews pass. Argo turns it on or off and reads it back; it keeps no choice of its own.
_Avoid_: Merge when ready (for the concept), auto-land

**Auto-archive**:
A choice, per PR association, that the Session is archived once that pull request is Merged or Closed and the Session has no other Open Change and no uncommitted files. It starts on for a pull request of the Session's own branch, found by discovery, and for one the Session's Agent attached; it starts off for one a person attached. Either way the person can turn it.
_Avoid_: Auto-close, cleanup

**Pull request record**:
What a Plugin last read of one pull request, kept in its own storage: the pull request, its Checks, and while it is Open its auto-merge and review comments, and why the latest read failed. The Session row, the Changes and the Operations all read it, and only the Plugin's sync writes it.
_Avoid_: PR cache, PR status, snapshot

**Comparison**:
What a Checkout's changed files are measured against: `main`, `uncommitted`, or another branch. `main`, the default, is the branch a Plugin names for the Session's work to merge into, such as its pull request's base, unless main has left that branch behind; otherwise the Project's main branch. That branch is the pull request's base branch in git's and GitHub's sense; never call the Comparison itself the base.
_Avoid_: Base, diff target

**Composer**:
Where the user writes the next prompt for a Session, with its Agent, model and mode controls.
_Avoid_: Input, chat box, prompt bar

**Starting choices**:
The model, effort and mode a new Session starts with, sent in that order because the model decides which effort levels and modes remain. Effort is ACP's `thought_level`; whether the model has effort at all comes from its `supportsEffort`.
_Avoid_: Preferences, defaults, config options (for the three alone)

**Session configuration**:
The Agent options a Session runs with: its model, effort, mode and the rest the Agent offers. Choices made before Send are applied in Starting choices order; a choice made during a Turn is held until the Turn ends.
_Avoid_: Settings, config options (for the whole set)

**Held choice**:
A Session configuration choice made while a Turn runs, held and sent to the Agent when the Turn ends.
_Avoid_: Pending option, queued config

**Slash command**:
A command or skill the Agent offers, named in a prompt as `/name` with optional arguments. Argo has two of its own, `/clear` and `/reload`, which act on the Session's Agent session and never reach the Agent; the Agent's own wins a name both have. An Agent may begin its own Prompt to a Session with one, which runs as the person's would (ADR-0012); `session.listSlashCommands` lists them, the repository's skills among them.
_Avoid_: Command (alone), shortcut, action

**Composer suggestion**:
An item offered in the Composer's `/` menu, from an Agent or a Plugin. An Agent's Composer suggestion represents a Slash command, which it states with `command`; a Plugin result is never one, whatever it inserts.
_Avoid_: Slash command (for a Plugin result), autocomplete item

**Follow-up suggestion**:
A proposed next Prompt based on the Session's context, offered in the Composer when what the user would naturally say next is clear. It becomes a draft only when the user accepts it.
_Avoid_: Composer suggestion (for this), autocomplete, next step

**Suggestion model**:
The model an Installed Agent predicts Follow-up suggestions with: the Session's own, or one from the Agent's model list. Each Agent starts on its vendor default.
_Avoid_: Prediction model, fast model

**Issue reference**:
An Issue named in a prompt as `#` and its number.
_Avoid_: Mention, issue link, tag

**Prompt**:
What is sent to a Session's Agent to start a Turn. It comes from the user, from another Session, from a Plugin or from a Schedule, and the Feed shows which; only the user's is the user's own message.
_Avoid_: Message (alone), input, instruction

**Queued Prompt**:
A Prompt waiting in a Session’s ordered queue for a Turn of its own: the person’s, a Plugin’s, a Schedule’s, the Conversation’s or another Session’s. It is future work, outside the Feed until it starts. A Plugin may withdraw one it sent, never anyone else’s. A Conversation keeps at most one waiting: its next request joins that one until it starts or the person edits it (ADR-0064).
_Avoid_: Pending message, draft Prompt

**Sent Prompt**:
A Prompt from a sender other than the person: another Session, a Plugin, a Schedule or a Conversation. An idle Session starts a Turn with it; a busy or paused one takes it at the end of its queue with its sender, and never resumes a paused queue. When the Agent supports steering, the running Turn takes it in at once, unless a Plugin sent it. The person's own Prompt is typed, not sent, and keeps its own busy behaviour.
_Avoid_: Plugin Prompt, non-user Prompt, steered Prompt

**Turn**:
A stretch of Agent work started by a Prompt or by the Agent, ending with a stop reason when the Agent finishes or the Session ends it.
_Avoid_: Run, request, exchange

**Conversation**:
A live spoken exchange between the person and a voice model, attached to one Session. What the person asks for reaches that Session's Agent as Prompts.
_Avoid_: Voice call, call, voice mode, live, chat

**Voice**:
One of the voices the person's ChatGPT account lists for a Conversation provider, each with a name, a description, an accent and a sample. The account keeps the chosen one, with the language the person speaks.
_Avoid_: Persona, speaker

**Read-out**:
The voice saying an Agent's result aloud in a Conversation, from the hand-over until the person speaks again. Because the Agent's message is already the record, a Read-out is neither stored nor drawn as live words (ADR-0064).
_Avoid_: Readback, voice summary

**Spoken answer**:
The person's allow-once, reject or picked option, said in a Conversation, to the one request the voice has asked about. That request is the Conversation's own Permission request, or a Permission request or Elicitation of a Session that Conversation's Session started. Argo reads it from the person's own words, heard after the voice announced that request, and applies it as a click would. Always-allow is never a Spoken answer. A Started Session's question with options takes the option the person names. Any other Elicitation whose form still needs a value the person would type or choose stays on screen. Proposed, pending Milad's approval.
_Avoid_: Voice consent, reply form, voice approval

**Conversation provider**:
A service or local model that runs a Conversation. A Server can have several; the person picks one in Settings › Conversation, and GPT-Live is the default.
_Avoid_: Voice provider, realtime provider, voice backend

**Screen sight**:
Letting an Agent or the voice of a Voice call see the Server Device’s whole screen as one still picture, taken by the desktop App when asked. An Agent can also ask for one picture of the foreground Argo window on a selected iOS or Android Paired Device. Nothing asks the person before a capture. Off until the person turns it on for the Device, shown to the person as one Notice, and never stored. The person reads it as "Screen sharing", the label of its switch on the Agent access page; "Screen sight" is the term in code and docs.
_Avoid_: Screen share (that is the person's own, below), screen capture, screenshot (for the feature; `app.screenshot` is the Operation); "Screen sight" in any text the person reads

**Screen share**:
The person sharing one Device's whole screen with one Session, started from the Composer's plus menu. The system asks for consent each time it starts. While it runs, the Device keeps only the newest frame in memory, and the Session's Agent sees that frame through `app.screenshot` when it asks. Nothing streams to the Server and nothing is stored. It stops only when the person stops it or the system ends it, such as when the screen locks; Argo never stops it by itself. When the system ends it, the Session's Feed and its Agent are told why. iOS 27 and later, Android and the Mac desktop App. Proposed, pending Milad's approval.
_Avoid_: Screen sight (the no-prompt capture behind the Settings switch), broadcast, screen recording, stream

**Stored Turn**:
A Turn as read back from storage, before the Writer's queued changes are laid over it.
_Avoid_: Turn row, saved Turn

**Agent session**:
The Agent's own live session behind a Session, identified by the Agent's session id.
_Avoid_: Vendor session, upstream session, Agent connection, process

**Registry**:
The public ACP Registry of Agents that Argo can run, and the copy the Server keeps for use offline.
_Avoid_: Session Registry (the Engine's live Sessions are its open Sessions), catalog (for the upstream list)

**Installed Agent**:
A Registry Agent the user installed on a Server, stored in `agent_servers` and downloaded on first launch.
_Avoid_: Saved Agent, configured Agent, catalog

**Launch environment**:
The environment variables an Installed Agent starts with, saved with it on the Server and edited on the Agent's page in Settings. Installing an Agent seeds it; a change applies from the Agent's next Session.
_Avoid_: Agent settings, env config

**MCP server**:
A program or service that gives an Agent tools over the Model Context Protocol. The Argo MCP server gives Agents access to Argo Operations. A **managed MCP server** is one the Server owns: the person connects it once, Sessions in every Project can use it, and Argo brokers every call so it can stop one at once. An Agent sees each by its own name, beside the distinct Argo MCP server, and keeps its own native configuration. Each broker proves its Session with a **broker token**, which reaches brokered MCP calls alone and no Operation, so a Session brokers with Agent access off.
_Avoid_: Connector, integration, tool server, context server

**MCP sign-in**:
The one account a Server is connected to a managed MCP server as. The Server keeps its credential in the OS secret store and never sends it to an Agent, and shows the account the service itself names. Sessions in every Project share it. Signing in again replaces it; Argo never falls back to another. A server that needs no authentication has none.
_Avoid_: MCP account, connection, credential, login

**Stop reason**:
Why a Turn ended: `end_turn`, `max_tokens`, `max_turn_requests`, `refusal`, `cancelled`, `error`, or `auth_required`.
_Avoid_: Exit status, finish reason, interrupted (as a Stop reason)

**Settled**:
A Session update that is closed: its Turn ended, or it belongs to no Turn. Every Turn ending settles its Turn's Session updates, which will not change again, and a Tool call still running then is settled as cancelled. A row that belongs to no Turn is written settled at once, because no Turn ending will come for it, and it may still grow. The exception is a turnless Tool call still `pending` or `in_progress`, which stays unsettled until the Agent reports how it ended.
_Avoid_: Closed, finalised

## What a Session shows

**Feed**:
The ordered list of Session updates that Argo shows for one Session.
_Avoid_: Timeline, transcript, log, history

**Reading place**:
Where a reader left a Session's Feed: the row they were reading and where it sat in the view, or the Feed's end.
_Avoid_: Scroll position, scroll offset

**Session snapshot**:
Everything a Session shows that is not in its Feed, such as its title, state, Live header, Background Tasks, and the Agents it started. It is sent whole on each change.
_Avoid_: Session state (one field of it), session details

**Session update**:
One entry in the Feed, such as an agent message, a tool call, or a plan update. Its kinds use ACP names.
_Avoid_: Event, item, message

**Agent message**:
Text that the Agent wrote to the user in a Turn.
_Avoid_: Assistant message, reply

**Agent thought**:
Reasoning text that the Agent showed in a Turn. It is never read as an Agent message.
_Avoid_: Reasoning, thinking

**Tool call**:
One action that the Agent took, such as reading a file, editing files, or running a command.
_Avoid_: Tool use, function call, command (for the action)

**Tool call facts**:
What the Feed needs to know about a Tool call, decoded once from its wire details: whether it explores, edits or runs a command, the path it names, and its permission outcome.
_Avoid_: Tool call meta

**Todo list**:
The Agent's live checklist for a Session, which shows the person how much of the work is done and how much is left. The Agent sets it whole with `session.setTodos` and then changes one step at a time with `session.setTodoStep`, where completing a step completes those before it; a checklist an Agent reports through ACP's `plan` is one too. The person turns it on or off in Settings. ACP calls it a plan, so its Feed row and wire types keep ACP's names (ADR-0006).
_Avoid_: Plan (for the checklist), task list

**Written plan**:
A plan document the Agent keeps without asking for approval, as Markdown text or only as a URI.
_Avoid_: Plan (for the document), Plan proposal, Todo list

**Attachment**:
An image or file the user adds to a prompt from their device. The Server stores it as a Blob, and the Agent receives an image as a picture and any other file as the file itself.
_Avoid_: Upload (in UI), Resource reference

**Resource reference**:
A resource the Agent names in its content by URI, with a name and optionally a description and embedded text. Argo shows it and does not open it.
_Avoid_: Link, attachment

**Permission request**:
A question from the Agent, or from Argo about an Operation the Agent called, to let a Tool call run, with options to allow or reject. The answer is only the chosen option. An Agent's request to leave plan mode is one: its Tool call carries the plan.
_Avoid_: Approval, prompt, Plan proposal

**Always allow grant**:
The person's Always allow answer to Argo's Permission request for an Operation that offers it (the Schedule Operations): Sessions whose delegation chain starts in the calling Session's Project then run that Operation in the same target Project without asking, during an active Turn. Settings › Agent access lists the grants, and revoking one makes those Sessions ask again.
_Avoid_: Allowlist, permission rule, trust

**Folder trust**:
The owner's yes to an Agent opening a folder, asked when the Agent refuses a Session's folder as not trusted (today only Cursor does). Argo shows the refusal as a Trust callout with Trust and Don't Trust. Trust writes the Agent's own record that the folder is trusted, then opens the Session again; Don't Trust leaves it closed. Only a Project's folder or a Checkout of one can be trusted: a Checkout Argo made and already removed is recorded as the folder Argo keeps that Project's worktrees in, which covers the Checkout the retry makes. A Checkout whose Project the owner already trusts is recorded before the Agent opens it, so a new worktree asks nothing. It is not a Permission request, which asks about a Tool call.
_Avoid_: Workspace trust, approval

**Elicitation**:
A question from the Agent that asks the user for information.
_Avoid_: User question, ask

**Input request**:
A Permission request or Elicitation that waits for the user's answer. A Session's pending Input request is its oldest Permission request, else its oldest Elicitation.
_Avoid_: Prompt, pending action

**Compaction**:
A point where the Agent condensed the Session history so that the Session can continue.
_Avoid_: Summarisation, context reset

**Auto-compact**:
The Server setting that makes Sessions compact on their own once their context reaches a count of tokens, on every Agent (ADR-0081). None leaves each Agent its own default.
_Avoid_: Auto-compaction threshold, compact percentage

**Smart zone**:
The first 100k tokens of a Session's context, where the Agent follows instructions best; past it is the dumb zone, whatever the window's size.
_Avoid_: Context percentage

**Unread**:
An idle Session with an Agent message that nobody has seen in its Feed on any App. Idle means no Turn runs or is about to start and the Agent reports no background work; for 2 s after its last background task ends, a Session still counts as working, since Claude Code starts its follow-up Turn only then.
_Avoid_: New, unseen

**Session badge**:
The count of Sessions that are Unread or have a pending Input request. Each qualifying Session counts once.

**Live header**:
The one line that says what the Agent is doing while a Turn runs, such as "Running pnpm test".
_Avoid_: Status line, spinner text

**Notice**:
A short message about the Session that is not from the Agent, such as a retry or a hook result.
_Avoid_: Notification, system message

**Notification**:
An alert that tells the person a Session needs input or a Turn ended, outside that Session's Feed.
_Avoid_: Notice, Feed entry

## UI

**UI kit**:
Argo's small set of kit components, tokens and prop names that every screen, and later every plugin, is built from.
_Avoid_: Design system (for the code), component library

**Kit component**:
One component of the UI kit, such as Button, List or Screen, drawn by Argo on every platform. A Plugin sends one by name and props; a Contracts schema defines its props, Slots and events once. A plain component is a function a Plugin author writes in JSX.
_Avoid_: Part, UI kit component, primitive

**SignIn**:
The kit component a Plugin's sign-in draws, laid out as Settings is: the step beside the service's mark, then FieldGroup rows, a device flow's code among them. The mark is the service's logo when the Plugin ships one, and the Plugin's own icon otherwise. `provideSignIn` and `signInGate` draw it for every step of either OAuth flow.
_Avoid_: OAuth window, sign-in card, login screen

**FieldGroup**:
A page's fixed rows of values and controls, such as Project details or Plugin settings, arranged in sections. Values save as they change, or a page that sends them puts one submit button below the FieldGroup. A Screen's `aside` holds one of the item's properties, such as an Issue's status, labels and assignees, drawn with the same rows; there it sizes to its rows instead of scrolling.
_Avoid_: Grouped list, settings list, Form, Metadata

**Field**:
One row in a FieldGroup, of a fixed type such as a value, a link, a toggle, a text field or a choice.
_Avoid_: Settings row, ListItem (for a Field)

**Control**:
A standalone input that sits on its own in a screen, such as a search field, a segmented control, a filter pill or a slider. A value that belongs to a page of fixed rows is a Field in a FieldGroup, not a Control.
_Avoid_: Input (for the kit folder), Field (for a standalone control)

**List**:
Rows of data of any length, such as Sessions or Agents, optionally in List sections.
_Avoid_: FieldGroup (for data rows)

**Selection mode**:
The state of a List while its rows are being chosen. Its own header (the count, Select All and Done or Close, and the selected Actions) replaces the Screen's header until selection ends. A Screen on iOS draws the Select entry that starts it.
_Avoid_: Edit mode (except for iOS's own), multi-select

**List section**:
A distinct group of items in a List, with an optional heading and footer.
_Avoid_: Group (when naming a List section)

**List look**:
How one List draws, resolved once from the platform, its appearance and where it sits (a popover, a sidebar): its insets, its headings and footers, whether rows are separated, and whether the web draws its grouped sections as cards or a phone draws them as corners. Every part of the List reads it; none asks the platform itself.
_Avoid_: Theme, style

**Diagram**:
A ` ```mermaid ` fence in Markdown, drawn in Argo's colours instead of shown as code, with a switch to its code. Agents check one with `diagram.validate` before sending it (ADR-0058).
_Avoid_: Chart (a Plugin's `Chart` draws data), graph

**Chart**:
A visual that plots named data series. A Chart has a label and a table that presents the plotted data to screen readers.

**Text size**:
The base size, in points, at which the web and desktop Apps draw their text, set per Device in Settings and stepped with Command-plus, Command-minus and Command-0. Panel widths do not change with it; the Frame keeps its pixel widths, and the text, its line and its controls grow.
_Avoid_: Zoom, page zoom, font size, scale

**Density**:
How tightly a List or a Card draws its content: `regular` or `compact`. A compact List draws each row as one line on a wide desktop or web window; phones and narrow windows always draw regular rows.
_Avoid_: Size, dense, condensed

**Nested row**:
A ListItem written inside another ListItem, its parent. A wide desktop or web window draws it one tree lane further in, with a rail from its parent; phones draw it flat, right after its parent. It always shows: a parent never folds.
_Avoid_: Sub-item, child row, tree item

**Pill**:
A short, static label that shows an Argo status or a label from a Plugin. A tracker label keeps its colour: the text takes it, over a lighter fill of it.
_Avoid_: Badge, chip

**Path text**:
A file path drawn on one line with its folder muted and its name strong. A narrow box cuts the folder's start, never the name, and the whole path shows in a tooltip only while it is cut; compact widths scroll it sideways instead.
_Avoid_: Breadcrumb, file label

**Row badge**:
A status dot or count drawn at the top-end corner of a row's leading icon or image.
_Avoid_: Badge (for a Pill)

**Avatar**:
A circular image or initials that identifies a person or Agent, with an optional StatusDot.
_Avoid_: Profile picture

**StatusDot**:
A small coloured dot that shows an item's state.
_Avoid_: Status indicator

**Screen**:
One entry on a navigation stack: its header (title, search, primary Action, Actions) and its content, declared together. A route shows one Screen; a Sheet stacks Screens of its own.
_Avoid_: Page, view (for a stack entry)

**Screen header**:
What a Screen's header holds once it is known where it is drawn: Argo's own heading, the iOS toolbar, or Android's top app bar and FAB. Each has its own room, so the header decides which Actions are buttons and which go to the overflow menu, the one primary Action, and the Select entry; a selecting List's header replaces all of them. The platforms only draw it.
_Avoid_: Header items, toolbar model

**Header site**:
Where a Screen's header draws, decided once from the facts around it: its own heading, the navigator's stack header, or a list column's top row. One function picks it; each site's drawing only draws.
_Avoid_: Header placement, header mode

**Content column**:
The column a Screen's heading and content keep to: on a wide window the reading width centred in the pane, inside the Screen's side margins; the aside's column beside the content widens it, so the reading width stays the content's. Each part of a Screen offers it to what it holds; a scroll view or grouped cards claim it and keep to it themselves, and the part pads anything else. A popover, a sheet's page or a FieldGroup's rows are outside it.
_Avoid_: Scroll column, heading inset

**Content wide**:
Whether a content column is at least the threshold (`--container-content-wide`) that draws the desktop Composer and cards. Under a Frame the page takes it from the column the Frame layout placed; a host with no Frame, such as Storybook, measures it; with neither, it follows the window. The threshold, the column's maximum and its gutters are one content rule.
_Avoid_: Container query, second measurement

**Centred modal**:
The one overlay a Dialog and a web Sheet both open in: a card centred over a dimmed backdrop, blurred on web and Electron, that keeps focus inside, closes on Escape, a backdrop press or the back button unless its content holds unsaved input, and hands focus back to what opened it.
_Avoid_: Dialog overlay, modal sheet (for the shared overlay)

**Settings modal**:
Settings on a wide window: a Centred modal over the whole dimmed window, holding Settings' list beside its open page, above the nav item the person left. A phone shows Settings as a nav item instead (ADR-0068).
_Avoid_: Settings dialog, Settings sheet, preferences window

**Actions**:
The verbs a Screen, a row or a tile offers, in sections, declared once and drawn as each platform draws them: header controls for a Screen, a context menu for a row or tile. They hold verbs only; a choice is a Menu.
_Avoid_: ActionList, action panel, action menu (for the declaration)

**Frame**:
The App's chrome around its pages: the rail, the section sidebar and the panes. It places them with a Scaffold.
_Avoid_: Shell, app shell, chrome

**Frame layout**:
Where every region of a wide window's Frame sits: the rail, the list, the page and its content column, the Workbench and the Inspector, with the dividers between them and how far each drags. It is worked out once from the window's width, the preferred pane widths and what the person asked of the sidebar, the Workbench and the Inspector; the content keeps its floor before the list folds, and the Workbench, drawn over the page, takes no width and shows where the page's gutters hold it by Codex's thresholds, the content column centring in the room beside it on a page too narrow to keep it centred.
_Avoid_: Geometry, legacy layout

**Scaffold**:
A kit component that arranges a screen's panes for its Size class, such as list and detail side by side on wide windows and drill-in on phones. Content is written once; the Scaffold places it.
_Avoid_: Layout (for a whole screen), template

**Workbench**:
The column beside a Session's Feed with summary cards for its sections, including Plugin cards. Cards show counts, totals and bounded previews; their bodies or items open full Inspector tabs, also reachable on phones.
_Avoid_: Inspector, right panel, second sidebar

**Place**:
Somewhere in the Frame that a page fills while it is shown: the window band, the sidebar or the Inspector column. The Frame offers it and a page claims it with what to draw; only the drawn page holds it. Most Places are offered on wide windows. The native iPad Inspector offers its Place at every width. The newest claim shows, and an older one is not restored when it ends. Selection mode is the one Place where the first claim holds it, unless a selecting List claims it.
_Avoid_: Host, slot (a Slot is a Plugin's)

**Inspector**:
The surface that shows a Workbench card's section in full, with a tab for its list and item details. Details include a Change's diff, an Agent's Feed or a Background Task's output; each Terminal is a tab of its own. The Workbench stays open beside it.
_Avoid_: Stage, detail pane, viewer

**Section**:
One kind of a Session's work, such as Changes, Agents, Background Tasks or a Plugin's. Each has a Workbench card that summarises it and an Inspector tab that shows it in full. Changes is always offered; Agents and Background Tasks are offered once the Session has some.
_Avoid_: Panel, pane, Workbench card (for the whole kind)

**Surface**:
A named background a kit component draws on: `background`, `card`, `muted` or `glass`, with its fill, radius and depth. There is no overlay kind; overlays draw their own.
_Avoid_: Panel, layer, tray

**Slot**:
A named place in a kit component that takes another component, such as a row's `leading` or `trailing`. Each Slot names the components it accepts.
_Avoid_: Render prop, child (for a named place)

**Size class**:
The width class an App lays itself out for: `compact` (below 600, and every phone), `medium` (600 to 1099) or `wide` (1100 and up).
_Avoid_: Breakpoint, wide mode
