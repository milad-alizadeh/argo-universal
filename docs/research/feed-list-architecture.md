# Feed list architecture: why the Feed jumps on iPhone, and what to build it on

Researched 2026-11-30 at `63fefece8`. Installed: `@legendapp/list` 3.7.3 with a local patch, React Native 0.88.0 on the New Architecture, Expo 58, Reanimated 4.7.1. Latest `@legendapp/list` on npm is 3.9.2 (27 November), with 4.0.0-next.0 published the day after.

Milad's question: the Feed is still jumpy on his iPhone. Rows load and then fall into place, text overlaps, and the layout reshuffles on a fast scroll up and down. Is Legend List the right foundation, and is our approach the best one?

## Short answer

Keep Legend List. Change how we use it.

Legend List is what the React Native teams building chat are moving to, and the one real alternative, FlashList v2, places and measures rows the same way and has open reports of the same faults. A switch would cost a rewrite of the Feed's scroll code and remove none of the causes below.

Our approach is the problem, in three ways.

1. **Rows change height after they are drawn.** On `main` every user and Agent message is laid out three times on iOS, the first time with no width, because of the SwiftUI host behind the long-press Copy menu. A long prompt adds "Show more" a layout late. Legend List places each row from the first height it measured, so a late change draws rows over each other. PR #2774 fixes the menu and is open.
2. **The JavaScript thread is too busy to correct in time.** Legend List needs JavaScript to place every row. Session dc8807ea measured 2 to 6 JavaScript frames a second on the iPhone during a scroll or a stream, on a Debug build. A correction that should take one frame takes a third of a second, and a fling outruns the rows that are ready.
3. **We wrapped the list in about 2,000 lines of our own scroll and placement code, and we are two releases behind.** The Feed switches between three ways of holding its position, steers Legend's anchor from a frame loop, and carries a patch for an animated follow. Legend 3.9.2 fixes several of the faults those were written for.

The path: land #2774 and the perf fixes, upgrade Legend to 3.9.2, make "a row keeps its first height" a rule every row kind follows, then hand the scroll position back to Legend's own props and delete our correctors one at a time. The Feed should draw `LegendList` directly instead of through the kit's general `List`.

One thing to know before reading on. A chat Feed is a solved problem in native code. In React Native it is not solved off the shelf. Vercel wrote that it "had to call `scrollToEnd` multiple times" and chose not to follow a streaming answer at all. Expensify carries six patches against Legend List and another chat team carries eight. So some friction comes with the platform. Most of ours does not.

## How the Feed renders today

### The list

The Feed is a Legend List, reached through the kit's general `List`. Nothing in the Feed imports `LegendList` itself.

```text
Feed                      features/feed/components/feed/feed.tsx
  FeedList                feed-list.tsx          position, Jump to latest
    FeedScroll            feed-scroll.tsx        list props
      List (kit)          kit/primitives/lists/list.tsx
        ListBehaviours → ListMenuRows → DataList → ListGrouping → RowHighlightProvider
          ScrollFadeList  kit/scroll-fade/scroll-fade-list.tsx
            LegendList    @legendapp/list 3.7.3, patched
```

Each row then sits inside Legend's container, the kit's `Row`, `DataListRow` and `ContentRowId`, the Feed's `FeedRow`, `SessionColumn`, the iOS visibility observer, `FeedItem`, and for a message the long-press menu and a Replaceable Slot. The kit's `List` exists for Sessions, settings and Plugin data. The Feed uses its scroll fade and none of its search, selection, moves, grouping or row highlights.

The list is not inverted. Rows run oldest first, the list opens at its end, follows the end while an answer streams, and pages older rows in above.

The props the Feed sets (`feed-scroll.tsx:68-97`):

| Prop | Value on iOS | Why the code says it is there |
|---|---|---|
| `estimatedItemSize` | 138 | The recorded Feeds average 138 pt a row on a phone |
| `getItemType` | the Session update kind, or the entry type | Legend keeps one running average height per type |
| `getFixedItemSize` | 0 for an empty streaming answer, otherwise nothing | The opening event can arrive before the first token |
| `recycleItems` | `true` | Reuse cells while scrolling |
| `drawDistance` | 600 until `onReady`, then 1600 | Fewer rows mount while the list opens |
| `initialScrollAtEnd` | `true` | Open at the newest row |
| `maintainScrollAtEnd` | instant, or animated while a Turn or a Conversation runs | Follow the end |
| `maintainScrollAtEndThreshold` | 0.02 of a screen | Only a reader at the very end follows |
| `maintainVisibleContentPosition` | `{ data: true }` away from the end, `false` at the end | Keep the reader's place |
| `renderScrollComponent` | swaps the native scroll anchor to the footer at the end | Pin the end as rows above it resize |
| `onStartReached` | off until `onReady` | Page older rows only once the list has settled |

### Row kinds

A row is a `FeedEntry` (`feed-entry.ts`): a Feed view item or the Live header. `feed-item.tsx` picks the component through four chained render functions, each narrowing the type the last one left: a Turn's end, a delegated row, a message row, a child reply, a parent result, a Subagent row, a Tool call, a Tool call group and an Exploration. A message row then branches again in `feed-message-row.tsx` on its Session update kind: user message, Agent message, Prompt, the two Conversation transcripts, Notice and Compaction.

Adding a row kind today touches five files: the view type (`view/feed-view.ts`), `feed-item.tsx`, the rhythm table in `feed-entry.ts` that sets the gap below each row, the type names in `feed-row-data.ts`, and `contentKey` in `feed-row.tsx`.

Charts did not add a row kind. A Chart is a fenced block inside an Agent message, drawn by a `renderFence` function the Feed hands to `Markdown` (`agent-message/chart-fence.tsx`, ADR-0066). So the Feed already has two places a new kind of content can go: a new entry, or a new block inside a message.

### Measurement and height estimates

Legend List places every row itself. Each row's container is `position: absolute`, and its `top` is React state that Legend computes by adding up the heights of the rows before it (`getContainerPositionStyle` and `PositionViewState` in the installed `react-native.mjs`). All the containers sit in one layer whose height is the list's total size. Yoga does not place one row under another.

A row that has never been drawn takes the running average of its type, or 138 pt before any row of that type has been measured (`getItemSize`). When the row mounts, Legend measures it synchronously in a layout effect, before the frame is painted (`measureContainersInLayoutEffect`), and moves the rows after it in the same pass. That is the path that works.

The path that does not work is a row that changes height after that first measurement, from inside itself. Legend's layout effect runs when its container renders. A state change in a child, or a size a native view reports back, does not render the container. Legend then learns the new height only from the native `onLayout` event, which reaches the JavaScript thread after the frame is already on screen. Until JavaScript runs and commits new `top` values, the row is drawn at its new height and its neighbours at their old places. Legend exports `useSyncLayout` so a row can ask for a synchronous re-measure, and the Feed calls it in two places (the clamp and the Collapsible).

Legend 3.7.3 also sets the content size and the row positions in separate commits on Fabric. The 3.9.2 changelog lists the fix: "On Fabric, lists without `anchoredEndSpace` update the content size and row positions in the same commit."

### Markdown and the Show more clamp

`Markdown` (`kit/primitives/content/markdown/markdown.tsx`) lexes the text with `marked`, keeps the identity of unchanged leading blocks (`keepBlockPrefix`), and draws each block as React Native `Text` and `View`. An Agent message has no clamp and no measurement.

A user message clamps to four lines (`user-message-bubble.tsx:12`). The clamp measures, in this order (`use-whole-line-clamp.ts`):

1. The first layout draws the text clipped to four lines plus one point.
2. `onLayout` reports the content's height into state.
3. If it passes the limit, an effect calls `measureLayout` on every paragraph and block, asynchronously, and sets the cut at the last whole line.
4. Another effect reports `overflowing`, the bubble sets state, and "Show more" mounts as a new line under the text.

So a long prompt has a final height only after three more renders, each started by a callback. PR #2774 measured it on a simulator: 117 pt, then 142 pt.

### The long-press menu

On `main`, every user and Agent message is wrapped in `ContextActions` for its Copy menu (`feed-message-row.tsx`). On iOS that is a SwiftUI context menu host (`kit/primitives/overlays/menu/context-menu.ios.tsx`, `LiftMenu`):

- its width is state that starts at 0 and is set from `onLayout` (line 37 to 40);
- the message is drawn inside an `RNHostView` in a SwiftUI `Host` with `matchContents`, which reports its height back to React Native a layout later.

PR #2774 recorded what a message's layouts were: `0×24`, then `370×96` inside a 24 pt host, then `370×96`. Three layouts for every message, the first with no width, which is the frame where a fling shows bullets with no text and empty bubbles. #2774 replaces the host with UIKit's menu through expo-router's `Link`, and is open.

Legend List has this exact report upstream. Issue [#452](https://github.com/LegendApp/legend-list/issues/452) is titled "Native context-menu (@expo/ui MenuView) in rows overlaps neighbours during fast fling", from a chat whose bubbles had a long-press Copy menu.

ADR-0020 already says why this goes wrong: "A native disclosure per Feed item would need a native host per item and would break LegendList's layout animation."

### Streaming

The Server batches live changes every 60 ms (ADR-0007). `use-feed-live.ts` batches again and writes the Feed into the query cache. `useFeedRowData` keeps the row object of every entry whose content, gap and streaming flag did not change, so one chunk redraws one row. The open Agent message re-lexes its whole text per chunk and redraws its last block. On iOS and Android each arriving run of text faded in by calling `setState` on every frame (`arriving-run.tsx`), which re-laid the paragraph out each frame. Session dc8807ea has removed that on its branch.

### Following the end and keeping the reader's place

On iOS the Feed switches between three ways of holding its position, chosen by React state (`use-feed-anchors.tsx`):

| Reader | Turn or Conversation running | Who holds the position |
|---|---|---|
| At the end | No | React Native's `maintainVisibleContentPosition`, pointed at the list footer by `feed-scroll-renderer.tsx`. Legend's own anchoring is off |
| At the end | Yes | Legend's `maintainScrollAtEnd` with `animated: true`. Legend's anchoring is off |
| Away from the end | Either | Legend's `maintainVisibleContentPosition` |

On top of those sit the Feed's own correctors:

| File | Lines | What it does |
|---|---|---|
| `keep-place.ts` | 180 | A `requestAnimationFrame` loop that reads a row's position and pushes Legend's anchor offset until the row stops drifting, for up to 500 ms |
| `use-feed-growth.ts`, `tool-call-group/use-growth-above.ts` | 159 | Notice a Tool call group growing at its top when older rows page in, and hold the reader's line |
| `use-collapsible-motion.ts` | 53 | Tell Legend a row's next height by hand (`setItemSize`) on each frame of a Collapsible |
| `feed-scroll-renderer.tsx`, `use-feed-anchors.tsx` | 110 | The three modes above |
| `use-feed-scroll-position.ts`, `use-restore-feed-anchor.ts`, `use-seek-feed-anchor.ts`, `use-resume-following.ts`, `feed-scroll-memory.ts`, `use-feed-position-save.ts` | 634 | Remember a reading place per Session, page back to find it, restore it, and resume following |
| `feed-end-motion.ts` and the Legend patch | 34 + 161 | Animated end-follow that re-aims while rows grow |

With the web-only followers and the row data helpers, the Feed's scroll and placement code is about 1,960 lines. 30 of the 100 commits to `components/feed` since 1 October have scroll, settle, anchor, follow, place, recycle or measure in their subject.

## Root causes

The three symptoms have one shape. A row is drawn, then its height or its place changes, and the change reaches the screen late.

### 1. Rows lay out more than once, and Legend places their neighbours from the first height

This is the cause of the overlap, and most of the late settle.

Because Legend sets each row's `top` from JavaScript, a row that grows after it was measured draws over the row below it until JavaScript commits new positions. In a normal-flow layout the same late change would only push the rows below down. In an absolutely positioned list it overlaps them.

What changes height after its first layout on `main`:

| Row | Layouts | Evidence |
|---|---|---|
| Every user and Agent message, through the SwiftUI menu host | 3 | `context-menu.ios.tsx:37-64`. #2774 counted 73 to 81 Agent messages and 124 to 133 user messages changing height per run of nine flings, and 2 and 66 after the fix |
| A user message longer than four lines | 2 to 4 | `use-whole-line-clamp.ts`, `user-message-bubble.tsx:61`. The 66 that remain after #2774 |
| Any row on its first mount | 2 | Estimate, then measured. Legend corrects this one before paint when JavaScript is on time |
| A streaming Agent message with the fade | One per frame | `arriving-run.tsx`. Removed on Session dc8807ea's branch |
| Two Charts back to back on a Feed 600 pt or wider | 2 | `fence-row.tsx`: stacked until the row's width is measured, then side by side. Not a phone |

Images and Charts are fine. A thumbnail has a fixed size (`feed-image.tsx`) and a Chart reserves its aspect ratio (`chart.tsx:23`).

### 2. The JavaScript thread is too busy to correct in one frame

Every correction Legend makes needs JavaScript: giving a container a row, measuring it, moving the rows after it, and adjusting the scroll offset. Session dc8807ea measured the thread on the iPhone (`docs/research/phone-performance.md` on `argo/swift-otter-43d609`): 2 to 3 frames a second during a scripted scroll of a long Feed, 5.9 while text streamed, and stalls of 0.3 to 3.8 s. Those are Debug-build numbers, with about 28% of the work being React's dev instrumentation.

At 3 frames a second a one-frame correction takes 300 ms. That turns a flicker nobody would see into rows sitting on top of each other. It also explains the blank Feed: a fling crosses the 1,600 pt draw distance in well under a JavaScript frame, so there is nothing drawn where the reader lands.

This cause belongs to any list that virtualises in JavaScript. FlashList works the same way.

### 3. Our own correctors swap who owns the scroll position

The table in "Following the end" is the evidence. Three modes of anchoring are chosen by React state, so the owner changes a render after the reader leaves the end or a Turn starts, in the middle of a gesture. `feed-scroll-renderer.tsx` replaces the `maintainVisibleContentPosition` value Legend passes its own scroll view, which is how Legend applies its scroll corrections on native (`ScrollAdjust` plus `{ minIndexForVisible: 0 }`). `keep-place.ts` writes Legend's anchor offset from a frame loop while Legend is also writing it. `use-collapsible-motion.ts` writes row sizes Legend has not measured.

Two of our settings also match open upstream reports. Issue [#525](https://github.com/LegendApp/legend-list/issues/525), "maintainScrollAtEnd permanently stops following after a follow lands short", was filed with `animated: true` and a threshold of 0.02, which is our configuration while a Turn runs. Issue [#470](https://github.com/LegendApp/legend-list/issues/470) reports that the animated follow "can't keep up with streaming" and that the instant one does.

Each of these was added to fix a visible fault, and their comments say which. Nearly all of those faults come from causes 1 and 2. A Feed whose rows keep their first height does not need them.

### 4. The opening sequence moves the list several times

Session dc8807ea's reopen runs on a long Feed moved the scroll offset 2 to 3 times and changed the content length up to 4 times over 5 to 8 s. The code shows where the moves come from:

- every row starts from an estimate on each mount, and an Agent message's height has nothing to do with the average of the others;
- the draw distance widens from 600 to 1,600 when `onReady` fires, which mounts and measures another screen of rows above;
- `onReady` also allows `onStartReached`, so an older page lands above right after;
- a remembered reading place starts a seek that pages back and scrolls again.

Legend 3.9.1 and 3.9.2 now do the first two themselves: "Lists wait until after first paint to widen the initial render range" and "Lists with a large draw distance show the first rows before mounting spare containers and widening the range over several frames."

### 5. We are two minor versions behind fixes for these symptoms

Installed: 3.7.3 (17 November). Latest: 3.9.2 (27 November). From the 3.9.2 changelog:

- "On native, `initialScrollIndex` lands on its target without a visible jump on mount when item sizes miss their estimate, with no added mount delay. #600"
- "New data that arrives right after a large scroll jump keeps the visible items in place instead of pushing them for a frame. #598"
- "On Fabric, lists without `anchoredEndSpace` update the content size and row positions in the same commit."
- "Row positions stay current when a row's first measurement matches its estimate, and measured sizes round to the nearest eighth of a point instead of down, so rows no longer shift 0.125 pt in an extra reposition pass."

And from 3.3.8, a prop we do not set: "`experimental_hideItemsUntilMeasured` to make items never display at provisional layouts and wait for correct sizing, at the cost of an extra render per recycled row. This fixes cases where slow item renders could display with gaps/overlaps when scrolling up quickly on slow phones."

### 6. Two smaller design choices that cost code

- A Tool call group is one row, and an older page can add Tool calls at its top. Content appearing above the reader inside a row is the one case no list library handles, and it is what `use-feed-growth.ts` and half of `keep-place.ts` exist for.
- `recycleItems` is on, but `feed-row.tsx:98` keys every row's content by its entry except a group, so a recycled message remounts its content anyway. Recycling reuses only the wrapper views, and it is the reason for the clamp's comment "A recycled prompt must not contribute its full expanded height."

### Symptom to cause

| What Milad sees | Causes |
|---|---|
| Rows load and then fall into place | 4, then 1 and 2 |
| Text overlaps | 1, held on screen by 2 |
| The layout reshuffles on a fast scroll up and down | 1 and 2, with 3 changing the anchor mid-gesture and the separate content-size commit in 5 |
| Blank Feed after a fling | 2 |

### What was and was not measured here

I ran nothing on a simulator. PR #2774 had already run the measurement this report needs, on an iOS simulator with the Long Feed fixture, and wrote the method into `docs/agents/profiling.md` on its branch. Session dc8807ea measured the iPhone. I read both and the code. Nobody has measured the Feed on a Release build, or with #2774 and the perf fixes together, so the share each cause holds after those land is not known.

## Why we patch Legend List

`patches/@legendapp__list@3.7.3.patch` changes two things, both on iOS only.

**The first hunk, from #2741, adds `retargetOnGrowth` to `maintainScrollAtEnd`.** During a Conversation the Feed follows its end with an animated scroll (`feed-end-motion.ts:16-22`). Legend aims one animated scroll at where the end was when it started. If a row grows during that animation, Legend marks a follow as pending and runs it after the animation resolves (`doMaintainScrollAtEnd` in the installed source). #2741 measured the result on a Release simulator: the Feed sat at the old target for 597 to 717 ms. The patch re-aims the running animation 32 ms after the growth, for small moves, and brought that to 36 to 71 ms.

This hunk is a sign we are fighting the library. An animated scroll toward an end that moves several times a second is our choice. Legend's documented default is an instant follow (`animated`: "Defaults to `false`"), and its 3.7.3 changelog says that path lands "at the new end in the same pass instead of a frame later". Nothing upstream does what the hunk does. 3.9.2 has no retarget in `doMaintainScrollAtEnd`, and no issue or PR proposes one. The nearest are open: [#470](https://github.com/LegendApp/legend-list/issues/470) (the animated follow cannot keep up with streaming), [#525](https://github.com/LegendApp/legend-list/issues/525) (it lands short and stops following) and PR [#507](https://github.com/LegendApp/legend-list/pull/507), which goes the other way and makes resize follows instant. The maintainer has not said which to use for a streaming row. As long as we animate the follow we carry this hunk through every upgrade.

**The second hunk, from #2745, fixes the opening scroll.** With `initialScrollAtEnd`, a row appended before the opening scroll finishes has no position yet. Legend resolves its offset as 0 and aims the opening scroll at the top. #2745 counted 68 cases of the rendered rows landing above the viewport across two stock replays, and none with the patch.

This one is a library bug, and upstream knows it. Issue [#547](https://github.com/LegendApp/legend-list/issues/547) describes the same mechanism, and PR [#549](https://github.com/LegendApp/legend-list/pull/549), "resolve a rearmed initial scroll target only once its row has a position", is the same fix. Both are open. The line our patch changes is unchanged in 3.9.2, so the hunk still applies after an upgrade unless #549 merges first. We have not told upstream that we hit it too.

Other teams are in the same position. Expensify keeps six patches against Legend 3.7.2, each the build output of an upstream PR, with a note to "remove a patch once a LegendList release contains its PR" ([details.md](https://github.com/Expensify/App/blob/main/patches/@legendapp/list/details.md)). Issue [#593](https://github.com/LegendApp/legend-list/issues/593) lists eight changes another chat team patches into 3.7.1. Patching Legend List for chat is normal today. Patching it to support a behaviour it does not have, as our first hunk does, is the part to stop.

## Is a chat Feed a solved problem?

In native code, yes, and the reason is the same in each case: the layout object knows a row's real height before the row is shown, or corrects the scroll offset in the same transaction that changes it. Apple documents the estimate-then-self-size model for `UICollectionViewFlowLayout.estimatedItemSize` and the bottom anchor for SwiftUI's `defaultScrollAnchor`. [ChatLayout](https://github.com/ekazaev/ChatLayout) is a custom collection view layout that "keeps content of the last visible item at the top or bottom of the UICollectionView during updates". Telegram's iOS app has its own list. I found nothing published about how the ChatGPT or Claude iOS apps build theirs.

In React Native there is no API that gives a text's height before it is drawn on Fabric. Fabric made `measure` synchronous for a view that is already mounted, and both list libraries were rewritten around that: draw the row, measure it in a layout effect, and correct before the frame is painted. That works when JavaScript is on time and the row's height is final at its first layout. Both conditions fail in our Feed today.

## Who uses Legend List for chat

Only what the makers wrote or what their public code shows.

| Who | Evidence | What they report |
|---|---|---|
| Vercel, v0 for iOS | [How we built the v0 iOS app](https://vercel.com/blog/how-we-built-the-v0-ios-app), 24 November 2025: "Our chat is powered by a few open source libraries: LegendList, React Native Reanimated, and React Native Keyboard Controller." | Not inverted. "We opted not to autoscroll as the assistant message streams." "We had to call `scrollToEnd` multiple times. If we didn't, our list would either not scroll properly, or scroll too late." |
| Expensify | `package.json` on `main` has `@legendapp/list ^3.7.2` beside `@shopify/flash-list 2.3.2`. PR [#100733](https://github.com/Expensify/App/pull/100733), "[LegendList 12/15] migrate report actions to chronological LegendList", is open | The chat list in production is still FlashList. The move to Legend is in progress and carries six patches |
| Rocket.Chat | PR [#7740](https://github.com/RocketChat/Rocket.Chat.ReactNative/pull/7740), open | Moves the room from an inverted FlatList to Legend 3.4.0, not inverted. Their numbers: open a room in 490 ms and 8 commits against 939 ms and 23, with a slower worst scroll commit, 197 ms against 83 |
| `@kesha-antonov/react-native-chat` | The maintained fork of gifted-chat. Its README names `AnimatedLegendList` as the message list | "The list renders oldest first, not inverted." "Leave `recycleItems` off: message rows hold state" |
| Margelo | [Building a native LLM chat app](https://margelo.com/blog/building-native-llm-chat-app-with-rag), July 2026 | `KeyboardAwareLegendList` with `anchoredEndSpace` |
| Expo's chat template | `EvanBacon/chat-template`, `conversation.tsx` | `AnimatedLegendList`, not inverted |

Not found: any team that publicly moved a chat off Legend List, and what Bluesky or T3 Chat use for chat. Of the names above, only Vercel has said it ships Legend List to users in a chat today.

## What the alternatives are

| | Bottom anchoring | Streaming growth | Variable heights | New row kinds | Known open problems |
|---|---|---|---|---|---|
| **Legend List v3** | `initialScrollAtEnd`, `alignItemsAtEnd`, `maintainScrollAtEnd`. Docs: "Avoid `inverted`" | Instant follow by default. The animated follow lags (#470, #525) | Measured in a layout effect after mount. Unmeasured rows use a per-type average. No per-row estimate (#492, #593) | `renderItem`, `getItemType` | Overlap from a 0-height frame (#545), blank after a fast scroll on old React Native (#565), jump on a tall prepend (#491), opening scroll during appends (#547) |
| **FlashList v2** | `startRenderingFromBottom`, `autoscrollToBottomThreshold`. The maintainer's advice for chat is to reverse the data ([#1844](https://github.com/Shopify/flash-list/issues/1844)) | Animated autoscroll by default. "Does not stay at bottom on dynamic height item updates" ([#1903](https://github.com/Shopify/flash-list/issues/1903), open) | The same: `position: absolute` rows, `measureLayout` in a layout effect, a per-type average that starts at 200 px, no way to hint a size ([#2526](https://github.com/Shopify/flash-list/issues/2526), open) | `renderItem`, `getItemType` | "Dynamic item height causes items to overlap during fast scroll" ([#2175](https://github.com/Shopify/flash-list/issues/2175), open), several `startRenderingFromBottom` glitches |
| **Inverted FlatList**, as gifted-chat and Stream Chat's default list | Free: offset 0 is the newest row | Grows away from the anchor, so appends do not move the list | VirtualizedList estimates | Any `renderItem` | gifted-chat is in maintenance mode. Vercel, Rocket.Chat and Expensify are all leaving inversion. Open React Native bugs on Fabric, including [#59731](https://github.com/facebook/react-native/issues/59731), an inverted FlatList that draws nothing at rest on iOS 27 |
| **Native list**, `UICollectionView` and `RecyclerView` | In the layout | In the layout | Self-sizing cells, corrected in one transaction | Every row kind written twice in native code, or React Native views hosted in cells | No vetted wrapper for React Native. Hosting a React Native view in a self-sizing native cell is the measured-host problem our SwiftUI menu already showed. It also goes against ADR-0001's one app for every platform |
| **Plain ScrollView with a bounded window of rows** | `scrollToEnd` and the native anchor | Normal flow: Yoga places the next row, so overlap cannot happen | No estimates at all | Any component | No app documents doing this on native. Our web benchmark (`docs/research/reports/Feed rendering architecture.md`) found it better at 82 entries and worse at 1,224, where the heap reached 200 MB |

Discord is the one maker that describes precomputing heights. It keeps its own list and uses FlashList "where dynamic heights are too cumbersome to precompute", and found FlashList "was blanking more frequently on low end Android devices" ([Supercharging Discord Mobile](https://discord.com/blog/supercharging-discord-mobile-our-journey-to-a-faster-app)).

Read down the Variable heights column. Legend List and FlashList v2 are the same design. Both draw a row at an estimated place and correct it after measuring, and both need JavaScript for the correction. FlashList would not have survived our SwiftUI menu host or our clamp any better. It has its own open overlap report.

## Recommendation

Keep Legend List, and make the Feed simple enough that the library's documented chat setup is all the scroll code there is.

### The architecture

```text
Feed
  LegendList                  drawn directly, with the Feed's scroll fade
    not inverted, oldest first
    initialScrollAtEnd        open at the newest row
    maintainScrollAtEnd       instant follow
    maintainVisibleContentPosition   on, always
    keyExtractor, getItemType, onStartReached, drawDistance
  renderItem → FeedRow        one switch on the entry's kind
    row kind                  a component of the entry and the column width
```

Three rules hold it together.

**A row keeps the height of its first layout.** The height may change later for two reasons only: new data for that row, or the reader's own tap. Everything else follows from this:

- A row draws from its entry. It does not measure its own content to decide what to draw.
- No native host that sizes itself from its content sits inside a row. ADR-0020 says this for disclosures. It should say it for everything.
- Anything that loads later reserves its space first. Images and Charts already do.
- A tap that changes a row's height calls Legend's `useSyncLayout` in the same commit, so the rows below move in the same frame.
- Nothing inside a row animates a layout property from JavaScript.

**Legend List is the only owner of the scroll position.** No frame loop writes its anchor, no custom scroll component replaces its native anchor, and the mode does not change when the reader leaves the end.

**Content appears above the reader only as new rows.** A row never grows at its top. Older rows that page in are a prepend, which the list handles.

### How a new row kind plugs in

There are two places, and both exist today.

- **A new block inside an Agent message**, as Charts are. It is a `renderFence` function for a fence language. Its only duty is to reserve its height before it draws, as `Chart` does with its aspect ratio.
- **A new entry in the Feed.** Add the entry to the view type, add one case to the switch that picks a row's component, and give it a place in the rhythm table. Today the switch is four chained functions in `feed-item.tsx` and the kind is named again in three more files. One exhaustive switch in one file would make a missing case a type error.

A check should enforce the first rule, because every fault in this report came from a row kind breaking it without anyone noticing. Legend's `onItemSizeChanged` reports each size change. In a development build the Feed can log any row whose height changes twice in one mount with no change to its data. That turns the method #2774 used by hand into something every new row kind gets for free. There is no native CI (ADR-0011), so this cannot be a test.

### The path, in order

This table is the plan as researched. Steps 3 and 5 to 8 are built; "What was built, and what the iPhone measured" below has the outcome, and ADR-0069 the decision.

| # | Step | Size | State |
|---|---|---|---|
| 1 | Land #2774: the menu host no longer lays a message out three times | Small | Open PR |
| 2 | Land Session dc8807ea's perf fixes, and take every later reading on a Release build | Medium | In progress on `argo/swift-otter-43d609` |
| 3 | Upgrade Legend to 3.9.2. Rebase the patch. Tell upstream we hit #547 | Small, but every `List` in the App moves with it | Not started |
| 4 | Make the clamp need no measuring | Small, after a design decision | Session dc8807ea has uncommitted clamp work |
| 5 | Follow the end instantly while text streams. Drop the animated follow and the first patch hunk | Small | Needs Milad's call |
| 6 | One anchoring mode. Remove `feed-scroll-renderer.tsx` and the at-the-end switch in `use-feed-anchors.tsx`, then `keep-place.ts`, the growth hooks, the draw-distance swap and the hand-written `setItemSize` | Large, mostly deletion | Not started |
| 7 | Draw `LegendList` directly from the Feed, with `recycleItems` off | Medium | Needs agreement on ADR-0032 |
| 8 | One switch for row kinds, and the development check | Small | Not started |

Steps 1 to 3 remove causes. Steps 4 to 8 remove our code. After step 3, repeat #2774's fling measurement on a Release build before going further. If no row changes height after its first layout and the Feed still overlaps, the fault is in Legend List, and it is worth trying `experimental_hideItemsUntilMeasured`, which the maintainer added for "gaps/overlaps when scrolling up quickly on slow phones".

Step 6 is the risky one. Each corrector was added for a fault somebody saw. Remove them one at a time, and for each one confirm on a device that its fault stays gone. Some may have to stay. The reading-place memory is a feature and stays either way.

### Decisions this needs from Milad

1. **The animated follow.** A glide to the new end as an answer streams is what the patch is for. An instant follow is Legend's default, and the upstream report on streaming (#470) says it keeps up where the animated one does not. Vercel does not follow at all. I recommend instant.
2. **The clamp.** A prompt can be clamped without measuring if the Feed decides from the text whether it is long, or if "Show more" is drawn over the clipped text instead of under it. Both change how a clamped prompt looks, so both need a design.
3. **Tool call groups that grow at their top.** When an older page holds the start of a group already on screen, the group grows upward. The alternative is to draw the older part as a group of its own above, which is a plain prepend. That changes what the reader sees at a page boundary.
4. **ADR-0032.** It says `List` always renders on LegendList, and the Feed reaches Legend through `List`. I am not proposing a different library, so the decision stands. I am proposing that the Feed stop being a kit `List`, because it uses almost none of it and pays for all of it in wrappers. The Feed is not a list of `ListItem`s, so I read this as outside ADR-0032, but it is the nearest decision and Milad should confirm.

### Trade-offs

- We stay on a library that ships almost daily and has a major version in preview. Upgrades need a look at the Feed each time, and the second patch hunk stays until upstream merges #549.
- Legend List still needs JavaScript to place rows. After the perf fixes a hard fling may still show a blank moment. A larger `drawDistance` trades that for more rows mounted.
- Rows still start from an estimate on their first mount. Legend corrects that before paint when JavaScript is on time. Upstream has no per-row estimate, and two open requests for one.
- An instant follow moves the text up a line at a time as it streams. That needs a look on a device before step 5 is called done.

### If it still is not smooth

The fallback is the plain ScrollView with a bounded window, the last row of the comparison. It cannot overlap, because Yoga places the rows. It costs mounting every row in the window on open, and it needs a rule for dropping rows far from the reader, which is custom code this repo avoids. It is worth a prototype on a device only if the Release measurement after step 3 still shows rows over each other with no row changing height. I would not switch to FlashList in any case. It moves us sideways.

## What was built, and what the iPhone measured

Added 2026-11-30, after the rebuild. ADR-0069 records the decision. Numbers are from an iPhone 16 Pro on a Debug build, in a Session of about 830 rows and 142,000 pt.

What changed: Legend List 3.9.2 with one patch hunk left (upstream #547 / PR #549); the Feed draws `LegendList` itself with only its documented props; the frame-loop anchor steering, the three anchoring modes, the animated follow, the hand-written row sizes, the restore-and-seek code and the web wheel and glide code are deleted.

| Measure | Before the rebuild (#2784's head) | After |
|---|---|---|
| Rows drawn over each other during a fling pass | 0 ms | 0 ms |
| Rows that changed height after their first layout | 0 | 0 |
| Scripted fling plan of 13.8 s (Legend's `scrollToOffset`) | 31.7 s | 28.4 to 28.9 s |
| Cold open: first rows, scroll moves | not taken | 0.9 to 1.1 s, 1 to 2 moves |
| Reopen of an idle Session: first rows, scroll moves | not taken | 0.7 s, 0 moves |

### Collapsibles

Opening and closing a Tool call or a Tool call group, three times each, sampled every JavaScript frame.

| | Animated, as before | Snapped |
|---|---|---|
| Height steps per toggle | 11 to 15 over 150 to 420 ms | 1 |
| Frames over 34 ms per toggle | 2 to 6, the longest 567 ms | the one commit, 100 to 290 ms |
| Header drift with the row in view | 0 pt | 0 pt |
| Rows in view while a row above them toggles | moved back 1 to 5 times, by up to 52 pt | 0 pt in Legend's own positions; one scroll adjustment of exactly the size change |
| Rows over each other | 0 frames | 0 frames |

The animation was a JavaScript frame loop that set React state and laid the list out again on every step, so it ran at about a third of the frame rate. Asking the list to measure on every step with `useSyncLayout` did not stop the rows in view from moving back. Only the single step did.

### Blank screen on a hard fling

Legend's own `scrollToOffset` renders its destination before it scrolls, so a scripted pass with it shows 1 to 3 blank stills of about 15. A finger does not do that. Scrolling the native scroll view directly, 6,000 pt every 300 ms, is the honest test, and stills agree with a per-frame estimate of how much of the view the mounted rows cover.

| Setting | More than half the view blank, per pass of about 28 s | Pass time | Longest JavaScript stall |
|---|---|---|---|
| `drawDistance` 1600, as shipped | 14.0 to 17.5 s; 9 to 10 blank stills of about 21 | 27 to 29 s | 1.1 to 1.2 s |
| `drawDistance` 3200 | 10.8 to 13.5 s | 30 s | 1.4 s |
| `drawDistance` 6400 | 6.9 to 7.6 s | 32 to 35 s | 1.6 s |
| `recycleItems` off | 16.4 to 18.3 s | 27 to 30 s | 1.0 to 1.1 s |

A larger `drawDistance` is the only prop that reduces the blank time, and it lengthens each stall. The JavaScript thread ran at 2 to 3 frames a second through every pass, so the limit is JavaScript on this build. Production-mode JavaScript on the phone has not been measured. Until it is, the shipped `drawDistance` stays at 1600.

## Not verified

- Nothing in this report was measured on a Release build. The JavaScript frame rates are from a Debug build.
- I ran no simulator. The row-height counts are #2774's.
- Whether 3.9.2 removes the need for the second patch hunk. The code it changes is the same. The behaviour around it changed.
- Whether an instant follow looks acceptable while streaming on a phone.
- Legend's `main` branch and 4.0.0-next.0 were not read.
- The Expo UI docs call the universal `List` "virtualized", and this repo's `expo-ui` skill says it is not. Not resolved, and not needed for this recommendation.
- Telegram's and Discord's native chat lists are described from their repositories and blog posts at a high level only.

A note on the brief. It named Session dc8807ea's report as `docs/research/iphone-feed-and-animation-performance.md`. That file does not exist on `argo/swift-otter-43d609`. The report there is `docs/research/phone-performance.md`, added in `0c0b96331`, and that is what I read.

## Sources

Code, at `63fefece8`:

- `packages/client/src/features/feed/components/feed/`: `feed.tsx`, `feed-list.tsx`, `feed-scroll.tsx`, `feed-scroll-renderer.tsx`, `feed-row.tsx`, `feed-entry.ts`, `feed-row-data.ts`, `use-feed-row-data.ts`, `use-feed-anchors.tsx`, `feed-end-motion.ts`, `use-feed-scroll-position.ts`, `keep-place.ts`, `use-feed-growth.ts`, `use-collapsible-motion.ts`
- `packages/client/src/features/feed/components/`: `feed-item.tsx`, `feed-message-row.tsx`, `feed-row-visibility.tsx`, `user-message/user-message-bubble.tsx`, `agent-message/agent-message.tsx`, `agent-message/chart-fence.tsx`, `feed-content/feed-content.tsx`, `feed-image.tsx`
- `packages/kit/src/primitives/lists/list.tsx` and `list/list-data-list.tsx`, `list/list-data.tsx`, `list/list-scroll-props.tsx`; `packages/kit/src/scroll-fade/scroll-fade-list.tsx`
- `packages/kit/src/primitives/content/markdown/`: `markdown.tsx`, `markdown-clamp.tsx`, `use-whole-line-clamp.ts`, `arriving-run.tsx`, `fence-row.tsx`
- `packages/kit/src/primitives/overlays/menu/context-menu.ios.tsx`, `packages/kit/src/primitives/actions/action/context-actions.tsx`
- `patches/@legendapp__list@3.7.3.patch`
- `@legendapp/list` 3.7.3 as installed and patched, `react-native.mjs` and `react-native.d.ts`: `getContainerPositionStyle`, `PositionViewState`, `ContainersLayer`, `useContainerMeasurement`, `measureContainersInLayoutEffect`, `getItemSize`, `requestAdjust`, `ScrollAdjust`, `ListComponent`, `doMaintainScrollAtEnd`, `normalizeMaintainVisibleContentPosition`
- `@legendapp/list` 3.9.2 from the npm tarball: `CHANGELOG.md`, `react-native.mjs`

Decisions: ADR-0001, ADR-0007, ADR-0011, ADR-0020, ADR-0032, ADR-0066.

This repo's own work:

- PR #2774, "Lay out iOS Feed messages once", and issue #2769
- PR #2741 and PR #2745, which added the patch
- `docs/research/phone-performance.md` on `argo/swift-otter-43d609` (Session dc8807ea)
- `docs/research/reports/Feed rendering architecture.md` and `Feed streaming motion.md`

Legend List:

- Docs: <https://legendapp.com/open-source/list/v3/llms-full.md>
- Issues [#452](https://github.com/LegendApp/legend-list/issues/452), [#470](https://github.com/LegendApp/legend-list/issues/470), [#491](https://github.com/LegendApp/legend-list/issues/491), [#492](https://github.com/LegendApp/legend-list/issues/492), [#525](https://github.com/LegendApp/legend-list/issues/525), [#545](https://github.com/LegendApp/legend-list/issues/545), [#547](https://github.com/LegendApp/legend-list/issues/547), [#565](https://github.com/LegendApp/legend-list/issues/565), [#593](https://github.com/LegendApp/legend-list/issues/593), [#606](https://github.com/LegendApp/legend-list/issues/606)
- PRs [#507](https://github.com/LegendApp/legend-list/pull/507), [#549](https://github.com/LegendApp/legend-list/pull/549), [#598](https://github.com/LegendApp/legend-list/pull/598)

FlashList:

- [FlashList v2: a ground-up rewrite](https://shopify.engineering/flashlist-v2), Shopify Engineering, 31 July 2025
- Docs: <https://shopify.github.io/flash-list/docs/usage>
- Source: `src/recyclerview/ViewHolder.tsx`, `RecyclerView.tsx`, `LayoutManager.ts` in `Shopify/flash-list`
- Issues [#1844](https://github.com/Shopify/flash-list/issues/1844), [#1903](https://github.com/Shopify/flash-list/issues/1903), [#2175](https://github.com/Shopify/flash-list/issues/2175), [#2526](https://github.com/Shopify/flash-list/issues/2526)

Apps and other libraries:

- Vercel: <https://vercel.com/blog/how-we-built-the-v0-ios-app>
- Expensify: <https://github.com/Expensify/App/blob/main/patches/@legendapp/list/details.md>, PR <https://github.com/Expensify/App/pull/100733>
- Rocket.Chat: <https://github.com/RocketChat/Rocket.Chat.ReactNative/pull/7740>
- gifted-chat's maintained fork: <https://github.com/kesha-antonov/react-native-chat>
- Stream Chat: <https://github.com/GetStream/stream-chat-react-native>, `package/src/components/MessageList/`
- Margelo: <https://margelo.com/blog/building-native-llm-chat-app-with-rag>
- Discord: <https://discord.com/blog/supercharging-discord-mobile-our-journey-to-a-faster-app>
- React Native `ScrollView`: <https://reactnative.dev/docs/scrollview>, and issue <https://github.com/facebook/react-native/issues/59731>
- Apple: `UICollectionViewFlowLayout.estimatedItemSize` and SwiftUI `defaultScrollAnchor(_:)` on developer.apple.com
- ChatLayout: <https://github.com/ekazaev/ChatLayout>
