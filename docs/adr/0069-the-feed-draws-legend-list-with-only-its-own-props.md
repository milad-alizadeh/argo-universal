---
status: accepted
---

# The Feed draws Legend List with only its own props

Owner-approved decision, 2026-11-30, after `docs/research/feed-list-architecture.md`.

The Feed reached Legend List through the kit's general `List`, and held its scroll position with about 2,000 lines of its own: a frame loop that steered Legend's anchor, three ways of holding the position chosen by React state, an animated follow that needed a patch to the library, row sizes written by hand, and a scroll-and-seek to restore a reading place. Each was added for a fault somebody saw. On an iPhone the Feed still drew rows over each other and went blank on a fling, and no one could say which layer moved the list.

## Decision

- **The Feed draws `LegendList` itself.** It is not a kit `List`. This narrows [ADR-0032](0032-one-list-and-one-list-item-drawn-by-argo-everywhere.md), which stands for every list of rows: the Feed is not a list of `ListItem`s and used none of `List`'s search, selection, moves or grouping. It keeps the kit's fade at its edges, as a frame around the list.
- **Only Legend List's documented props and state hold the Feed's position.** It opens with `initialScrollAtEnd` or `initialScrollIndex`, follows its end with `maintainScrollAtEnd`, keeps the reader's place with `maintainVisibleContentPosition`, pages older rows with `onStartReached`, and reads `isNearEnd` for Jump to latest, which is true only while the end is on screen. The Feed scrolls only when the reader presses Jump to latest, with `scrollToEnd`.
- **No custom scroll code.** Nothing in the Feed writes Legend's anchor or its row sizes, replaces its scroll component, runs a frame loop against it, or switches its props by where the reader is.
- **The follow is instant.** An animated scroll toward an end that moves several times a second is not something the library does.
- **A patch to Legend List exists only for a bug upstream tracks.** Today that is one hunk, for the opening scroll resolving an unplaced row's offset as 0 (upstream issue #547, PR #549). The patch file names the issue.
- **A row keeps the height of its first layout.** It changes only for new data or the reader's own press, and a press that changes it asks the list to measure in the same commit with Legend's `useSyncLayout`.
- **A Collapsible inside a virtualized list opens and shuts in one step.** Its height animation was a JavaScript frame loop that laid the list out again on every step. An animation stays in the Feed only if it runs on the UI thread and changes no layout.

## Proposed: the Feed glides while it follows text being written

Proposed 2026-12-03, pending the owner's approval. Until he approves it, the decision above stands and this section records what the proposal changes. The Feed should move up smoothly as an answer streams, as ChatGPT's does: with the instant follow alone the text above jumps a line at a time.

- **The list's follow stays instant.** `maintainScrollAtEnd` is unchanged, and nothing in the Feed writes a scroll position, Legend's anchor or a row's size. "No custom scroll code" stands.
- **The frame around the list glides.** When the row being written grows while the reader is at the Feed's end, the frame is drawn lower by the growth, at most two lines of text, and eases back into place in 325 ms on the VoiceGlow's curve, the length and curve streamed text fades in on. It is one transform, played on the UI thread on iOS and Android and by the browser on the web, with no render, no layout and no frame loop. The list never hears of the glide.
- **The glide starts in the frame the list follows in.** On iOS and Android the UI thread reads the list's scroll position, the offset the Feed's edge fade already follows, and starts the glide in the turn that position jumps. On the web the row reads its own height in the commit that grew it. A glide that starts a frame late shows the text jump up, back, then glide, which is worse than no glide.
- **Reanimated writes a transform to the view at once.** `IOS_SYNCHRONOUSLY_UPDATE_UI_PROPS` and `ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS` are on in `apps/universal-app/package.json`, for every Reanimated animation in the App. Without them a transform waits for a commit of the shadow tree, and on the iOS Simulator 8 glides in 55 chunks landed a frame after the list's follow. They are compiled in, so changing them needs a native build.
- **A row is written until its text has all shown.** The Markdown reveals streamed text on its own ticks, so an answer's last words are drawn after the Agent finished it. The row stays the one being written until its Markdown says the reveal has caught up, and for one glide after, so the follow of its last line glides as the lines before it did. Proposed 2026-12-08, pending the owner's approval.
- **Only there.** Opening a Session, Jump to latest, the reader's own scrolling, rows that arrive whole and paging older rows all move at once, as before. Under Reduce Motion nothing glides.
- **It stays only while it costs no frames.** The glide ships with frame times measured beside the instant follow, and is removed, with this section, if a later measurement shows it dropping frames.

Rejected again: Legend's animated follow (`animated: true`), for the reasons above and in the research.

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
