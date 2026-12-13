---
status: accepted
---

# The Feed draws Legend List with only its own props

Owner-approved decision, 2026-11-30, after `docs/research/feed-list-architecture.md`.

The Feed reached Legend List through the kit's general `List`, and held its scroll position with about 2,000 lines of its own: a frame loop that steered Legend's anchor, three ways of holding the position chosen by React state, an animated follow that needed a patch to the library, row sizes written by hand, and a scroll-and-seek to restore a reading place. Each was added for a fault somebody saw. On an iPhone the Feed still drew rows over each other and went blank on a fling, and no one could say which layer moved the list.

## Decision

- **The Feed draws `LegendList` itself.** It is not a kit `List`. This narrows [ADR-0032](0032-one-list-and-one-list-item-drawn-by-argo-everywhere.md), which stands for every list of rows: the Feed is not a list of `ListItem`s and used none of `List`'s search, selection, moves or grouping. It keeps the kit's fade at its edges, as a frame around the list.
- **Only Legend List's documented props and state hold the Feed's position.** It opens with `initialScrollAtEnd` or `initialScrollIndex`, follows its end with `maintainScrollAtEnd`, keeps room below a new Prompt with `anchoredEndSpace`, keeps the reader's place with `maintainVisibleContentPosition`, pages older rows with `onStartReached`, and reads `isNearEnd` for Jump to latest, which is true only while the end is on screen. The Feed scrolls only to bring a Prompt into place once Legend reports its rows measured, with `scrollToIndex` for a Prompt that just arrived and `scrollToEnd` for a running Turn's Prompt as the Feed opens, and when the reader presses Jump to latest, with `scrollToEnd`.
- **No custom scroll code.** Nothing in the Feed writes Legend's anchor or its row sizes, replaces its scroll component, runs a frame loop against it, or switches its props by where the reader is. One exception, below: whether a new Prompt keeps room is read once from whether the reader is at the end as it arrives.
- **The follow is instant.** An animated scroll toward an end that moves several times a second is not something the library does.
- **A patch to Legend List exists only for a bug upstream tracks.** Today that is one hunk, for the opening scroll resolving an unplaced row's offset as 0 (upstream issue #547, PR #549). The patch file names the issue.
- **A row keeps the height of its first layout.** It changes only for new data or the reader's own press, and a press that changes it asks the list to measure in the same commit with Legend's `useSyncLayout`.
- **A Collapsible inside a virtualized list opens and shuts in one step.** Its height animation was a JavaScript frame loop that laid the list out again on every step. An animation stays in the Feed only if it runs on the UI thread and changes no layout.

## A new Prompt rests at the top, and the Feed does not follow its answer

Owner-approved 2026-12-13, after research into how ChatGPT, Claude, v0 and agent clients scroll on a phone. It replaces the glide proposed on 2026-12-03, which shipped and is removed. Following a streaming answer moved the text under the reader several times a second; on a phone the follow lands a frame after each line, so the Feed stuttered. Read from the code, each new line also hid the end for that frame, so Jump to latest could blink.

- **A Prompt that arrives while the reader is at the end moves to the top of the view, below the header.** `anchoredEndSpace` keeps room below it the height of the view, less what is below the Prompt, and the Feed scrolls to the Prompt once, animated unless Reduce Motion is on.
- **Its answer writes into that room, and the Feed does not scroll.** Streamed text and new rows grow downward; once they outgrow the room they run on below the view, where Jump to latest offers them. While a Prompt is pinned or a Turn runs, `maintainScrollAtEnd` follows only the view and the Composer changing size, never a row.
- **A Turn already running when the Feed opens at its end lands with its Prompt at the top, without motion.** A Feed that opens at the reader's place stays there. A settled Session keeps no room, and follows rows measuring after it opens so it ends above the Composer. A Prompt that pages in from history pins nothing, and nor does one that arrives while the reader is away from the end, such as one from another Device or a Sent Prompt: whether the reader was at the end is read once, as the Prompt arrives. A Prompt the person types while scrolled up therefore pins nothing either; the Feed cannot yet tell their own Prompt from one arriving.
- **Jump to latest reads the end as on screen within 0.1 of a screen** (`onEndReachedThreshold`), wider than a line of text, so the end stays on screen in the frame between a row growing and the list following it. The follow keeps 0.02: at 0.1, older rows landing above the reader moved the row being read.

Rejected: following the answer, instant or glided, and Legend's animated follow (`animated: true`). Reanimated's synchronous UI props flags, turned on for the glide, stay on: they are compiled into the native build and serve every Reanimated animation.

## Consequences

- The reading place is restored only when its row is still among the rows held. The Feed no longer pages back to find it.
- When an older page gives a Tool call group on screen its first Tool calls, the group grows at its top and the reader's line moves. A fix belongs in the Feed view, where the older part can be a group of its own, not in scroll code.
- The Feed follows its end while its screen is hidden.
- A fault in the list is Legend List's or a row's. A row that changes height late is fixed in the row. A list fault is reported upstream, and patched only once it has an issue or PR there.

## Considered options

- **Keep the correctors and tune them.** Rejected: they hid which layer was at fault, and two of them matched open upstream reports of the faults they caused.
- **FlashList v2.** Rejected: it places and measures rows the same way and has its own open report of rows overlapping on a fast scroll.
- **A native list.** Rejected for now: every row kind would be written natively or hosted in a self-sizing cell, against [ADR-0001](0001-one-expo-app-for-every-platform.md). It is the only option that cannot go blank while JavaScript is busy.
- **A windowed ScrollView.** Kept as the fallback if a Release build still goes blank on a fling: rows in normal flow cannot overlap and mounted rows cannot go blank, at the cost of mounting the whole window on open.
