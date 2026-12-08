---
status: proposed
---

# A sheet's first page closes, and only a page pushed inside it goes back

Proposed, pending Milad's approval.

A phone shows a lot of work in bottom sheets: Agents, Background Tasks, the Workbench and the Composer's sheets. When the Feed opened an Agent's Feed, the Agents sheet opened on its list and pushed the Agent's Feed straight over it. So the first page the person saw had Back, leading to a list they had never opened.

## Decision

- **The first page a sheet opens on has Close, never Back.** Close is the X, or a page's text `closeLabel`, and only where the sheet can be dismissed.
- **Back appears only on a page pushed inside the same sheet,** and returns to the page before it. Back names that page.
- **The kit `Sheet` applies the rule, not each screen.** A page pushed while the sheet opens, before its pages are first drawn, becomes the page the sheet opens on: it takes the root's place, with nothing below it. Pages pushed after that go on top of it with Back. iOS, Android and the web's compact drawer all draw it from the same stack, so a new sheet follows the rule without any work of its own.
- **Screens reuse the kit's Close and Back.** A sheet draws no back or close button of its own.

## Considered Options

- **Fix each sheet that opens on a pushed page.** Rejected: the next sheet built the same way would repeat the mistake.
- **Keep the list below the opened page, and Back to it.** Rejected: Back would lead to a page the person never visited, and Close would need a second tap.

## Consequences

- When an Agent's Feed is opened from the Feed, the Agents sheet opens on that Feed with Close. Opened from the Agents list, the Feed is pushed over the list and keeps Back to it.
- A sheet that swaps content in place, rather than pushing a page, gets no Back from the kit. To follow the rule, it has to push the page instead.
- A wide window's popovers and centred dialogs don't change. They draw no page header of their own.
