# Apple Reminders and Calendar for Agents

Researched 2026-12-14 on a Mac running macOS 27.2.1. Question: how can Argo give its Agents tools that create and manage Apple Reminders and Calendar events on the Server Device, so they reach the person's iPhone through iCloud?

## Answer

- **Apple has nothing official to call.** Apple ships no MCP server for Calendar or Reminders. No Apple document says that macOS 26 or 27 lets an outside Agent call App Intents. Apple's only MCP and ACP support is in Xcode (§1).
- **Use EventKit through a small Swift helper that Argo signs.** EventKit is the only route that is fast, handles recurrence, alarms and time zones, and asks for Calendars and Reminders consent rather than Automation. Both maintained community servers use it: `FradSer/mcp-server-apple-events` (a Swift CLI) and `mattt/iMCP` (a Swift app). The archived AppleScript server stubbed out Calendar reads because they were too slow (§2, §3).
- **Leave the helper attributed to Argo.app.** The packaged App starts the Supervisor as its child, so macOS should treat Argo.app as the responsible app for the helper too. The macOS prompt then names Argo, and the grant appears under Argo in System Settings. That requires `NSCalendarsFullAccessUsageDescription` and `NSRemindersFullAccessUsageDescription` in Argo.app's Info.plist, probably with the hardened-runtime `personal-information` entitlements. The helper must not disclaim responsibility: a helper responsible for itself would let any local process reuse its grant. FradSer removed its disclaim shim for this reason (§4).
- **Ship it as a first-party Plugin, `apple-calendar`.**
  - Reads are `read`/`allow` Operations.
  - Creating a reminder, completing one and creating an event are `act`/`allow`.
  - Updates and deletes are `act`/`ask`.
  - Granting macOS access is a `person-only` Operation the person presses in the App.
  - The Plugin reaches the helper through `process:exec`, with one exact verb per Capability and JSON on stdin. Its argument patterns then never need `**`, which ADR-0030 would label Full access (§5).
- **Open decision:** a Plugin cannot name a helper bundled inside Argo.app today. A `process:exec` `command` is a bare name on PATH or an absolute path. ADR-0030 has no way to name a path inside the Plugin's own folder. Milad must choose how a Plugin reaches a binary that Argo signed (§6).

## Sources

- **Apple, primary:** EventKit and Info.plist reference, read as the JSON that developer.apple.com's pages render from. The HTML pages return no body text to a fetch. Also [TN3152](https://developer.apple.com/documentation/technotes/tn3152-migrating-to-the-latest-calendar-access-levels), Apple's [June 2026 developer press release](https://www.apple.com/newsroom/2026/06/apple-aids-app-development-with-new-intelligence-frameworks-and-advanced-tools/), the Shortcuts user guide, and the local `man shortcuts`, `man osascript` and `sdef` output.
- **Source code read** (default branch, cloned 2026-12-14):
  - [FradSer/mcp-server-apple-events](https://github.com/FradSer/mcp-server-apple-events) at `a7a09e8`, with its vendored [FradSer/event](https://github.com/FradSer/event)
  - [mattt/iMCP](https://github.com/mattt/iMCP)
  - [supermemoryai/apple-mcp](https://github.com/supermemoryai/apple-mcp)
  - [Omar-V2/mcp-ical](https://github.com/Omar-V2/mcp-ical)
- **Argo:** the files linked inline, and the `plugin.guide` Operation, run on 2026-12-14.
- **Not readable:** Apple Developer Forums threads returned a bot check (HTTP 429). The search-result summaries of [thread 731504](https://developer.apple.com/forums/thread/731504) and [thread 805245](https://developer.apple.com/forums/thread/805245) agree with the Qt write-up cited in §4. Read them in a browser before relying on the details.

## 1. Official Apple routes: none for outside Agents

- **No system MCP.** Apple's June 2026 release says Xcode 27 takes plug-ins "through the Model Context Protocol" and connects "any agent compatible with the Agent Client Protocol". It says App Intents connect apps to Siri. It does not say that outside Agents can call App Intents or the system apps' actions ([newsroom](https://www.apple.com/newsroom/2026/06/apple-aids-app-development-with-new-intelligence-frameworks-and-advanced-tools/)). Xcode's MCP bridge is documented, but it exposes Xcode only ([Giving external agents access to Xcode](https://developer.apple.com/documentation/xcode/giving-external-agents-access-to-xcode)).
- **App Intents to MCP is a rumour.** 9to5Mac found MCP code tied to App Intents in the macOS 26.1 betas ([9to5Mac, 2025-09-22](https://9to5mac.com/2025/09/22/macos-tahoe-26-1-beta-1-mcp-integration/)). It is a press report, and I found no Apple document behind it. One secondary site reports MCP for iWork on macOS 27 ([ontimebrief](https://ontimebrief.com/en/2026/10/29/apple-opens-iwork-documents-to-outside-ai-agents-via-mcp/)). That is unverified, and it covers iWork, not Calendar or Reminders.
- **The App Intents overview** lists Siri, Spotlight, Shortcuts, widgets, controls and the Action button as consumers. It has no agent or MCP consumer ([App Intents](https://developer.apple.com/documentation/appintents)).
- **Shortcuts is the only official automation surface an outside process can run.** See §3.5.

## 2. Community MCP servers

| Repo | Stars, last push | License | How it reaches the data | Permission model |
| --- | --- | --- | --- | --- |
| [FradSer/mcp-server-apple-events](https://github.com/FradSer/mcp-server-apple-events) (was `mcp-server-apple-reminders`) | 248, 2026-12-12 | MIT | TypeScript MCP server that runs a vendored Swift CLI, `event`, on EventKit. Calendar.app scripting is used only for attendees, and CalDAV only for deleting one occurrence | Calendars and Reminders consent, attributed to the app that launched the server. Write confirmation through MCP form Elicitation is off by default |
| [mattt/iMCP](https://github.com/mattt/iMCP) | 2,091, 2026-12-14 | MIT | A sandboxed Swift app owns EventKit. An `imcp-server` stdio CLI relays to it over a Unix socket and checks code signatures in both directions | The app holds the grant. Each calendar can be set read-only, "created by iMCP" or all |
| [supermemoryai/apple-mcp](https://github.com/supermemoryai/apple-mcp) (Dhravya's) | 3,112, archived, 2025-08-11 | MIT | AppleScript through `run-applescript` | Automation. Calendar reads return a stub event |
| [Omar-V2/mcp-ical](https://github.com/Omar-V2/mcp-ical) | 338, 2025-04-21 | MIT | Python with PyObjC on EventKit | Deprecated `requestAccessToEntityType`. The README says Claude must be launched from a terminal for the prompt to appear |

Star counts and push dates are from `gh api repos/...` on 2026-12-14. About ten newer EventKit MCP repos have 0 to 4 stars and were not evaluated, for example `dvnrsn/eventkit-mcp` and `pilafdob/apple-calendar-reminders`.

What the code shows:

- **AppleScript Calendar reads were given up.**
  - `apple-mcp`'s `utils/calendar.ts` returns a fake event titled "No events available - Calendar operations too slow", with the note "Calendar.app AppleScript queries are notoriously slow and unreliable" (lines 95–115).
  - Its search returns an empty list for the same reason (line 177).
  - Opening an event only activates Calendar, "event search too slow" (line 332).
- **FradSer chose attribution to the caller over a self-responsible helper.**
  - `features/eventkit-host-attribution.feature`: the server "launches the validated event binary directly", "never resolves or executes the legacy shim", and "does not retry through a self-responsible helper".
  - README §macOS Permissions: "The server does not bypass this restriction by making a public helper self-responsible: doing so would let unrelated local processes reuse that helper's Calendar and Reminders grant."
- **A helper with no GUI session can hang on the first prompt.** FradSer's README says a server launched over SSH or by launchd "can block forever waiting on a permission prompt that can never be rendered". It kills `event` after 30 s, and the CLI gives up on an unanswered prompt after 15 s ([issue #113](https://github.com/FradSer/mcp-server-apple-events/issues/113)).
- **The helper's own Info.plist and entitlements.**
  - FradSer embeds `scripts/event-Info.plist` with `-sectcreate __TEXT __info_plist` (`scripts/build-event.mjs` line 325). The plist holds every usage key, legacy and macOS 14 alike.
  - It signs the CLI with `com.apple.security.personal-information.calendars` and `.reminders` (`scripts/event.entitlements`) because "hardened-runtime binaries must hold the entitlements to be allowed to request EventKit access" (`build-event.mjs` line 379).
- **Some features EventKit cannot express.**
  - `EKCalendarItem.attendees` is read-only, so FradSer invites attendees through Calendar.app scripting. That needs Automation consent and a GUI session (README §Attendees).
  - It deletes one occurrence of a series over CalDAV, because "every occurrence shares one EventKit identifier". Apple's documentation agrees: `event(withIdentifier:)` "locates the first occurrence" ([doc](https://developer.apple.com/documentation/eventkit/ekeventstore/event(withidentifier:))), and recurring external identifiers "are the same for all occurrences… you may want to use the start date" ([doc](https://developer.apple.com/documentation/eventkit/ekcalendaritem/calendaritemexternalidentifier)).
  - Argo can instead find the occurrence with `predicateForEvents(withStart:end:calendars:)` around its start date. This is unverified in code.
- **Confirmation in practice.**
  - FradSer's `features/write-confirmation.feature` binds each confirmation to exactly one write. Its README admits the confirmation is off by default, which "removes its per-write confirmation barrier against prompt injection".
  - iMCP's `CalendarSelection.WriteAccess` (`readOnly`, `createdByIMCP`, `all`) refuses to change events it did not create, unless the person allows that calendar (`App/Services/CalendarSelection.swift` line 204).

## 3. The five routes compared

### 3.1 EventKit in a Swift helper (recommended)

- **Access levels (macOS 14+).**
  - Events: full access or write-only.
  - Reminders: full access only.
  - "Your app can't request read-only access". Reading needs full access ([Accessing the event store](https://developer.apple.com/documentation/eventkit/accessing-the-event-store)).
  - Write-only cannot read even the events the app created, and its calendar list is "a single virtual calendar" ([same page](https://developer.apple.com/documentation/eventkit/accessing-the-event-store); [requestWriteOnlyAccessToEvents](https://developer.apple.com/documentation/eventkit/ekeventstore/requestwriteonlyaccesstoevents(completion:))). Argo's tools need full access to both, because update, complete and delete must read first.
- **Info.plist keys.**
  - `NSCalendarsFullAccessUsageDescription` and `NSRemindersFullAccessUsageDescription`.
  - Without them, iOS 17 "automatically denies any access request" ([Accessing the event store](https://developer.apple.com/documentation/eventkit/accessing-the-event-store)). The page states this for iOS. That macOS behaves the same is unverified, but FradSer's README reports the same denial without a prompt.
  - The deprecated `requestAccess(to:)`, linked against the macOS 14 SDK, "doesn't prompt the user for access and throws an error" ([TN3152](https://developer.apple.com/documentation/technotes/tn3152-migrating-to-the-latest-calendar-access-levels)).
  - Argo supports macOS 15 and later ([ADR-0029](../adr/0029-argo-runs-on-ios-18-and-macos-15-and-later.md)), so the new methods and keys are all it needs.
- **Entitlements.** `com.apple.security.personal-information.calendars` is added once "App Sandbox or Hardened Runtime" is on ([doc](https://developer.apple.com/documentation/bundleresources/entitlements/com.apple.security.personal-information.calendars)). The sandbox case is required: "all sandboxed macOS apps must include" it. Whether a hardened, unsandboxed responsible app needs it is unverified, but FradSer's build says it does for the helper.
- **Data model.**
  - `EKReminder` adds only `dueDateComponents`, `startDateComponents`, `isCompleted`, `completionDate` and `priority`.
  - The shared `EKCalendarItem` has `title`, `notes`, `url`, `location`, `timeZone`, `alarms`, `recurrenceRules` and the identifiers.
  - No EventKit symbol covers tags, subtasks, sections or flagged. This comes from the symbol lists of [EKReminder](https://developer.apple.com/documentation/eventkit/ekreminder) and [EKCalendarItem](https://developer.apple.com/documentation/eventkit/ekcalendaritem). FradSer keeps subtasks in the notes for this reason.
  - A recurrence rule cannot be edited, only replaced ([EKRecurrenceRule](https://developer.apple.com/documentation/eventkit/ekrecurrencerule)).
  - Saves and removes take an `EKSpan` of this event or future events ([EKSpan](https://developer.apple.com/documentation/eventkit/ekspan)).
  - Range queries are cut to four years and return events "in the default time zone" ([predicateForEvents](https://developer.apple.com/documentation/eventkit/ekeventstore/predicateforevents(withstart:end:calendars:))).
  - `eventIdentifier` "most likely changes" when an event moves calendar ([doc](https://developer.apple.com/documentation/eventkit/ekevent/eventidentifier)). `calendarItemIdentifier` is lost on a full sync ([doc](https://developer.apple.com/documentation/eventkit/ekcalendaritem/calendaritemidentifier)).
- **iCloud.** EventKit writes to the local store. macOS syncs any calendar whose account is iCloud, and the iPhone then shows the change. The identifier for an item across devices is `calendarItemExternalIdentifier` ([doc](https://developer.apple.com/documentation/eventkit/ekcalendaritem/calendaritemexternalidentifier)). A calendar or list "On My Mac" never reaches the phone, so the tools should report each calendar's account and default to the store's default calendar or list. The sync behaviour is general knowledge, not checked against an Apple page.
- **Cost.** One Swift file built with `xcrun swiftc`, as `argo-screen-share` already is ([forge.config.mts](../../apps/desktop/forge.config.mts)), and signed with the App. Every call is fast and local.

### 3.2 A Node native addon

- **In Electron's main process:** this conflicts with [ADR-0002](../adr/0002-a-local-server-owns-all-machine-work.md), under which Electron's main process does no machine work. It would also not work for a Server started without the desktop App.
- **In the Server:** the Server runs on the person's own Node, not Electron ([environment.ts](../../packages/process/src/environment.ts) `nodeExecutable`; [signing.ts](../../apps/desktop/scripts/signing.ts) "The Server runs under the person's own Node"). An addon would have to match whatever Node ABI the person has installed. Plugin code runs in a worker without Node globals, so a Plugin could not load an addon anyway.
- **Not worth it:** the attribution is the same as for a helper, and the build is more fragile.

### 3.3 `osascript` with AppleScript or JXA

- **Consent is different.** Scripting Reminders.app or Calendar.app asks for Automation (Apple Events) consent for each target app, not Calendars or Reminders consent. The responsible app needs `NSAppleEventsUsageDescription` ([doc](https://developer.apple.com/documentation/bundleresources/information-property-list/nsappleeventsusagedescription)). With the hardened runtime it also needs `com.apple.security.automation.apple-events`, unless the target is signed by the same team ([doc](https://developer.apple.com/documentation/bundleresources/entitlements/com.apple.security.automation.apple-events)).
- **The dictionaries are thin.**
  - Reminders exposes name, body, completed, due dates, priority and flagged. The local `sdef /System/Applications/Reminders.app` has no recurrence, tags or subtasks.
  - Calendar has events, alarms and read-only attendees (`sdef /System/Applications/Calendar.app`).
- **Reliability.** The target app is launched for every call. Calendar queries are slow enough that `apple-mcp` gave up on them (§2). Scripts built from strings also invite injection unless every value is escaped.
- **Where it fits:** only as a fallback, for example to invite attendees, as FradSer does.

### 3.4 Shortcuts CLI

- **What it can do.** `shortcuts run <name> [--input-path - ] [--output-path - ]` runs a shortcut that already exists. To create or edit one, "use the Shortcuts application" (`man shortcuts`). Argo could also ship shortcuts signed with `shortcuts sign`.
- **Setup and consent.**
  - The person must import or build every shortcut.
  - The Shortcuts app asks for access per shortcut, offering Allow Once, Always Allow or Don't Allow ([Adjust privacy settings](https://support.apple.com/guide/shortcuts-mac/adjust-privacy-settings-apd961a4fc65/mac)).
  - Apple advises against shortcuts that ask for input on the command line, because "the command line process pauses" ([Run shortcuts from the command line](https://support.apple.com/guide/shortcuts-mac/run-shortcuts-from-the-command-line-apd455c82f02/mac)).
  - Whether a per-shortcut prompt appears when no one is at the Mac is unverified.
- **Data passing.** Input and output are files or text, so typed parameters would travel as JSON text that the shortcut parses.
- **Verdict:** high setup cost and opaque failures. Useful only if Argo wanted no native code at all.

### 3.5 Summary

| Route | Setup | macOS prompts | Reliability and speed | Recurrence, alarms, time zones | Works from Argo's Server |
| --- | --- | --- | --- | --- | --- |
| EventKit helper | Build and sign one Swift binary | Calendars and Reminders, full access, named after the responsible app | Fast and local | Yes, through EventKit | Yes, attributed to Argo.app when the App started the Server (§4) |
| Native addon | Builds per Node ABI | Same | Fast | Yes | Fragile; impossible from Plugin code |
| `osascript` | None | Automation, once per target app | Slow Calendar queries; launches the apps | Partial | Yes, with the same attribution |
| Shortcuts | The person builds or imports shortcuts | Per shortcut, inside Shortcuts | Depends on each shortcut | Whatever its actions offer | Yes |
| Community MCP server | Install it and add it to each Agent | Its host's | Varies | FradSer: yes | Outside Argo's Operations and policies |

## 4. Who macOS asks, under each Argo launch mode

- **How macOS chooses.** macOS asks for, and stores, consent under the responsible process.
  - A child inherits its launcher's responsibility unless it was spawned with `responsibility_spawnattrs_setdisclaim`.
  - A terminal makes the terminal app responsible.
  - The responsible app's Info.plist must hold the usage description ([Qt blog, "The curious case of the responsible process"](https://www.qt.io/blog/the-curious-case-of-the-responsible-process); also the Apple DTS answers in the forum threads under Sources, unread).
  - Apple calls the algorithm complex and changing (Apple forum summaries; unverified in full).
- **Packaged App.**
  - Argo.app's main process starts the Supervisor with `spawn(node, …, { detached: true })` ([child.ts](../../packages/process/src/child.ts) `startService`; [server-process.ts](../../apps/desktop/src/main/server-process.ts)).
  - `detached` makes a new session, not a disclaimed one, so the Server, its Plugin host and any helper should be attributed to Argo.app. This is inferred from the rule above and needs a spike.
  - Argo.app's Info.plist has no Calendars, Reminders or Apple Events key today. Checked locally with `plutil` on `/Applications/Argo.app`. [forge.config.mts](../../apps/desktop/forge.config.mts) `extendInfo` adds only `NSMicrophoneUsageDescription`.
  - The App is signed with the hardened runtime and exactly the entitlements `allow-jit` and `audio-input`, and [signed-app.ts](../../apps/desktop/scripts/signed-app.ts) `runtimeChecks` fails a build with any other. That check would need the two `personal-information` entitlements added.
- **Keep running after quit.** The Supervisor outlives the App. Whether macOS can still show a prompt that names an app which has quit is unverified. So the grant should be made while the App is open (§5, `apple-calendar.connect`).
- **`argo server` or `pnpm --filter @repo/server dev` in a terminal.** The terminal is responsible. On this Mac, Terminal.app declares no Calendars or Reminders key, and Ghostty declares only the legacy keys. Development runs will therefore be denied, or prompt under the terminal's name. The Plugin's tests must fake the helper, as the Plugin kit already allows: "replace an executable such as `gh` with a fixture on `PATH`" ([ADR-0025](../adr/0025-plugins-run-on-the-server-and-draw-argo-components.md)).
- **A Server run by launchd or over SSH:** Argo does not do this today. There would be no GUI session, the prompt can hang (FradSer #113), and the helper must time out.
- **Disclaiming the helper instead** would make the helper responsible for itself. It would then need its own embedded Info.plist and entitlements, as FradSer's old shim had. The grant would then belong to a binary that any local process can run. FradSer and iMCP both rejected that. iMCP checks the caller's audit token and code signature before it serves anything ([iMCP README](https://github.com/mattt/iMCP), §Architecture).

## 5. Recommended Plugin: `apple-calendar`

### How it reaches EventKit

- **The Plugin.** A first-party Plugin under `plugins/apple-calendar`, granted at load like every Plugin in `plugins/` ([ADR-0030](../adr/0030-plugins-get-only-the-capabilities-their-manifest-declares.md)).
  - Plugin code runs in a worker without Node globals, so it calls `argo.process.run({ argv, input, timeoutMs })` ([argo-calls.ts](../../packages/contracts/src/plugins/argo-calls.ts) `ProcessCommand`).
  - It calls the helper, `argo-eventkit` (name to decide), with one verb per Capability and the parameters as JSON on stdin. For example: `{ "kind": "process:exec", "command": "argo-eventkit", "args": ["reminders.create"] }`.
  - Exact arguments keep the Capability narrower than the "`**` counts as Full access" rule of ADR-0030. The consent copy should still say "Reads and changes your Calendar and Reminders".
- **Answers and limits.** The helper writes one JSON object to stdout. It ends with a distinct exit code for `notDetermined`, `denied` and `writeOnly`, so the Plugin can explain the problem. It gives up on an unanswered prompt within about 15 s, well inside the Operation limit of 30 s (`operationLimitMs`, [plugin-operations.ts](../../packages/contracts/src/plugins/plugin-operations.ts)).
- **Granting access.**
  - `apple-calendar.connect` calls `requestFullAccessToEvents` and `requestFullAccessToReminders`.
  - It is `person-only`, like `home.connectBridge` ([plugins/home/plugin.json](../../plugins/home/plugin.json)), so the macOS prompt appears while the person is at the Mac and pressed the button.
  - Every other verb only checks `authorizationStatus` and never prompts. A Settings or Plugin page shows the access state and the connect button.
- **Pages.** A page is optional for the first version. The tools are Operations, which Agents reach through `operation_run`.

### Params and formats

Operation params are only strings, numbers or booleans ([plugin-operations.ts](../../packages/contracts/src/plugins/plugin-operations.ts) `PluginOperationParam`), so lists and rules are encoded as strings:

- **Instants:** ISO 8601 with an offset, for example `2026-12-15T09:00:00+01:00`. The helper rejects a value without an offset.
- **Time zone:** `timeZone` is optional and IANA, for example `Europe/London`. It defaults to the Mac's.
- **All-day and date-only values:** a date with no time, `2026-12-15`. A reminder's date-only due date has no time components, so it is due that day.
- **Lists:** `calendarIds` and `alarms` are comma-separated. `alarms` holds minutes relative to the start, for example `-15,-60`.
- **Recurrence:** `recurrence` is a subset of RFC 5545 RRULE: `FREQ`, `INTERVAL`, `BYDAY`, `BYMONTHDAY`, `COUNT` and `UNTIL`. The helper maps it to `EKRecurrenceRule` and refuses anything else.
- **Every answer** carries ISO instants, the calendar's account and its type (iCloud or local), and `allowsContentModifications`.

### Operations

| Operation | Tier, policy | Params | Answers |
| --- | --- | --- | --- |
| `connect` | act, person-only | — | Access status for events and for reminders |
| `reminders.listLists` | read, allow | — | `[{ id, title, account, accountType, isDefault, writable }]` |
| `reminders.list` | read, allow | `listIds?`, `completed?` (default false), `dueFrom?`, `dueTo?`, `search?`, `limit?` | `[{ id, externalId, listId, title, notes, due, dueAllDay, priority, completed, completedAt, alarms, recurrence }]` |
| `reminders.create` | act, allow | `title`, `notes?`, `listId?` (default list), `due?`, `priority?` (`none`, `high`, `medium`, `low`, which map to 0, 1, 5, 9), `alarms?`, `recurrence?` | The reminder |
| `reminders.complete` | act, allow | `id`, `completed?` (default true) | The reminder |
| `reminders.update` | act, ask | `id` and any field of create, with `""` to clear a field | The reminder |
| `reminders.delete` | act, ask | `id` | `{ deleted: true, title }` |
| `calendar.listCalendars` | read, allow | — | `[{ id, title, account, accountType, colour, writable, isDefault }]` |
| `calendar.listEvents` | read, allow | `from`, `to` (at most 4 years apart, per EventKit), `calendarIds?`, `search?`, `limit?` | `[{ id, externalId, occurrenceStart, calendarId, title, start, end, allDay, timeZone, location, notes, url, alarms, recurrence, isRecurring, hasAttendees }]` |
| `calendar.createEvent` | act, allow (see below) | `title`, `start`, `end`, `allDay?`, `timeZone?`, `location?`, `notes?`, `url?`, `calendarId?` (default calendar), `alarms?`, `recurrence?` | The event |
| `calendar.updateEvent` | act, ask | `id`, `occurrenceStart` (needed for a recurring event), `span` (`this`, `future`), and any field of create | The event |
| `calendar.deleteEvent` | act, ask | `id`, `occurrenceStart?`, `span` (`this`, `future`) | `{ deleted: true, title, span }` |

- **Ids.** An id is EventKit's `calendarItemIdentifier`. The helper finds an occurrence with a range predicate around `occurrenceStart`, not with `event(withIdentifier:)`, which returns only the first occurrence. `externalId` is returned for matching across devices.
- **Attendees** are out of scope. EventKit cannot add them (§2).
- **`ask` needs a Turn.** It raises Argo's Permission request and needs the calling Session's active Turn ([ADR-0044](../adr/0044-argo-is-driven-through-one-operation-registry-and-the-argo-cli.md)). A Schedule-driven Session can therefore create, but cannot change or delete, without the person. That is the intended boundary.

### Which writes ask, and why

- **Creating does not ask.** A new item is visible on the phone and easily undone. A Session that cannot add a reminder without a tap defeats the feature. If Milad prefers, `calendar.createEvent` can be `ask`. Unlike a reminder, an event in a shared calendar is seen by other people.
- **Updates and deletes ask.**
  - Anyone who can send the person an invitation, or share a calendar, controls the titles and notes an Agent reads. A read is therefore a prompt-injection channel. FradSer's own feature file treats "synchronized item content" as unable to authorize a write.
  - A delete with `span: future` removes a whole series and is not undoable through EventKit.
  - `askWhen` could narrow a delete's asking to `span: future` only. That still leaves one-off deletes unasked, so I would not use it.
- **Optional extra:** iMCP's rule that items Argo did not create cannot be changed. The Plugin would record each created item's id in its own storage and let a setting widen the rule.

## 6. Open questions and ADR flags for Milad

1. **How a Plugin names a helper Argo signed.** This is not decided, and ADR-0030 does not cover it. A `process:exec` command is a bare name on the Server's PATH or an absolute path ([capabilities.ts](../../packages/contracts/src/plugins/capabilities.ts) `ProcessCapability`). The helper lives in `Argo.app/Contents/Resources` when packaged and under `.native/` in development, as `argo-screen-share` does ([handle-screen-share.ts](../../apps/desktop/src/main/handle-screen-share.ts)). The choices:
   - **(a)** The Server puts Argo's own helper folder on the PATH it gives Plugin processes.
   - **(b)** A new Capability form names a path inside the Plugin's folder. That runs code from the Plugin folder, which ADR-0030 keeps read-only to the Plugin but never discusses executing.
   - **(c)** Core owns the EventKit Operations and no Plugin runs the helper. This conflicts with ADR-0025's "everything else is a Plugin".
2. **Who owns the build.** The helper's build and signing would move or copy the desktop App's `swiftc` step, which runs from `forge.config.mts` today. The Server then depends on a file that only the packaged App ships. A Server started without the App, from `argo server`, has no helper and no Argo attribution. Is the feature desktop-App-only, which is ADR-0022's Server Device, and degraded otherwise?
3. **Info.plist and entitlements.** Adding the two usage keys and the two `personal-information` entitlements changes the App's signed identity checks ([signed-app.ts](../../apps/desktop/scripts/signed-app.ts)). Confirm that the hardened runtime needs the entitlements on Argo.app itself when the helper only inherits attribution. This is unverified, and a spike would settle it.
4. **Attribution through a detached Node child.** A spike should confirm that the prompt names Argo when the request comes from a helper under the person's Homebrew Node, under a detached Supervisor. It should also check what happens after the App quits while keep-running is on.
5. **`calendar.createEvent` policy:** `allow` or `ask`? See §5.
6. **Plugin id and placement:** one Plugin for both apps, or `apple-reminders` and `apple-calendar`? They share one helper and one consent screen, so I suggest one.
7. **Not ADR conflicts, but worth stating:** helpers spawned by the Server keep [ADR-0002](../adr/0002-a-local-server-owns-all-machine-work.md). Reading Calendar on the iPhone itself, for example through `expo-calendar`, would conflict with ADR-0002, and it is not needed, because iCloud syncs.

## Not verified

- That macOS denies, with no prompt, a request whose responsible app has no usage key. Apple says this for iOS; FradSer's README reports it for macOS.
- That a detached `node` Supervisor, its Plugin host and a helper are attributed to Argo.app, and that this survives the App quitting.
- Whether a hardened Argo.app needs the `personal-information` entitlements when it is only the responsible app.
- iCloud sync timing to the iPhone.
- Whether a Shortcuts per-shortcut prompt appears when the shortcut runs from `shortcuts run` with no one at the Mac.
- Any Apple MCP or App Intents surface for outside Agents beyond Xcode: I found none, but Apple forum threads were unreadable.
- The 2026-10 iWork MCP report.
