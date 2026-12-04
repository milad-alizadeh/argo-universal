# Started Session card in the Feed: options

Paper page: "Feed · Started Session card · options" in the Argo file.

When a Session's Agent starts another Session with `session.new`, the Feed draws a plain "Start Session" Tool call row. These boards explore a card in its place, so it is plain that a Session was started and a tap opens it. Design only; nothing is built.

- `A · Session row card.png`: the Sessions list row on a card plate, with a latest activity line. Sessions started together share one plate.
- `B · Live window.png`: one card per Started Session with a two-line window: what its Agent last said and the line it is on now.
- `C · Branch line.png`: no plate. Rows hang off a thin rail under one muted heading, in the Feed's own row type.
- `D · Progress card.png`: one compact card per Started Session that leads with its Todo list as a step bar.

Each board draws iOS, Android and desktop, in light and dark. States, top to bottom in every frame: running, needs input, done with PR, failed. The strip at the bottom shows one card as its Started Session progresses.

## What the card can show today

The `session.new` result holds only `sessionId`, so the card reads the live Session by id (`SessionInfo`, `SessionSnapshot`):

- Title (`title`; it is the Prompt's first words until the Agent names the Session) and the Agent's logo (`agent`). There is no model icon in the app; the model is text in `configOptions`.
- Status, drawn with the app's status dot: `running` and `needs_input` pulse, `unread` is a finished Session nobody has opened, `failed` is still, `idle` draws none.
- Latest activity: `activity`, the Live header (`liveHeader.text`) and the pending request's title (`pendingPermission.title`).
- Todo progress: `plan {done, inProgress, total}` (direction D).
- Changes: `changes {files, additions, deletions}`. The PR comes from the GitHub Plugin, not core.

Gaps a build would have to close: no failure reason is on the wire (the database has `session.failure`), and the last Agent message (direction B) is read from the Started Session's Feed.

ADR-0069 holds a Feed row at the height of its first layout until new data arrives, so B and D reserve their lines from the start.

## References looked at

- Cursor, cloud subagent inline in the chat: https://cursor.com/docs/subagents (demo video frames). A quiet two-line row: title, model and a cloud mark, then the task. A click opens the subagent in place. A "1 Working" pill sits above the Composer.
- Cursor 3 Agents window: https://cursor.com/changelog/3-0. Status dots on sidebar rows carry the state.
- Linear agent session card: https://linear.app/developers/agent-interaction. "Agent · Working 04:35" header, the request quoted under it, and an open-externally button.
- Linear coding sessions: https://linear.app/changelog/2026-06-11-coding-sessions. Header reads issue, then PR title with +34 −18; "Worked for 32s" lines.
- Linear agent activity: https://linear.app/changelog/2025-07-30-agent-interaction-guidelines-and-sdk. Icon, verb and object rows; "Thinking…" as the one live line. A delegate hangs off its owner on an elbow line.
- Linear coding sessions on mobile: https://linear.app/changelog/2026-07-30-coding-sessions-on-mobile. A "Delegated" card: title, then "Working" and the latest step.
- Slack Work Objects unfurl: https://docs.slack.dev/messaging/work-objects-overview/. App icon, title, a status sublabel, two or three fields, and an "as of" footer.
- Devin in Slack: https://docs.devin.ai/integrations/slack. Plain thread messages; "awaiting your response" is a message, not a state on a card.
- Dribbble, Guildhall (agents list): https://dribbble.com/shots/27790292. Row detail is the latest activity: "Writing code · step 14 of 22".
- Dribbble, Rask (agent coordination): https://dribbble.com/shots/27760910. Small cards with a state edge, an activity line and a status chip.
- Dribbble, AI Mission Control: https://dribbble.com/shots/27597654. "Live Activity" cards: model and time, agent name, current action.
- Behance, AI Agent for Tech Teams: https://www.behance.net/gallery/242839531. Stacked cards on a phone with a two-line body.
- Mobbin, mobile cards: https://mobbin.com/explore/mobile/ui-elements/card. A status chip inside a card (flight "On time"). Search needs a sign-in, so only the public page was seen.

Not captured: ChatGPT, Claude and Codex show their task and subagent rows only inside signed-in products, and their public pages hold no still of them.

What works across them: the row or card names the work, not the tool; one line says what is happening now; state is a small mark, not a banner; changes and the PR sit at the end; the whole item opens the work.
