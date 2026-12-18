# Reanimated 4 CSS animations: what to move, and what moving actually buys

Audited 2026-12-18 at `271554f9b`, read-only. Installed `react-native-reanimated` is **4.7.1**, resolved from `packages/kit`, `packages/client` and `apps/universal-app` (catalog pin in `pnpm-workspace.yaml`). Every animation in `apps/universal-app`, `packages/client` and `packages/kit` is inventoried below. Nothing was changed.

## Short answer

Two of the premise's three claimed benefits do not hold on iOS and Android in 4.7.1, and the third does not hold on web the way it reads.

1. **"No JS per frame on native" is already true of the worklet code.** A `useAnimatedStyle` driven by `withTiming` runs its updater on the UI thread; the JS thread does nothing per frame. Moving it to `animationName` removes no per-frame JS, because there is none.
2. **"A C++ engine, so no commit" is not true here.** `CSSAnimationsRegistry` and `CSSTransitionsRegistry` flush through the *same* `performOperations` → `commitUpdatesBatch` path as `AnimatedPropsRegistry`, the registry that backs `useAnimatedStyle` (`Common/cpp/reanimated/NativeModules/ReanimatedModuleProxy.cpp:778-793`). With `IOS_SYNCHRONOUSLY_UPDATE_UI_PROPS` and `ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS` both `false` in the installed static flags, a CSS animation costs a Fabric commit per frame exactly as a worklet does. This is [`phone-performance.md`](phone-performance.md) cause 5, and the API change does not address it.
3. **"Plain CSS on web" is true, and measured here it cut JS scripting about 4× but raised total main-thread time.** See [Measured](#measured).

So the ranking below is **not** "worklet versus CSS". It is, in order of what the evidence supports:

- **A. Stop animating layout properties.** `height`, `width`, `right`, `marginRight`, `paddingBottom` go through Yoga every frame on every one of the three platforms, whichever API sets them. Nine animations in the app do this today. This is the one change with measured precedent in this repo and the one worth doing first.
- **B. Move *declarative, state-change* motion to CSS** for the code it deletes and the web parity it buys, not for native frame time.
- **C. Leave scroll-, gesture-, keyboard-, audio- and physics-driven motion as worklets.** CSS cannot express it.

## How this was verified

- **The inventory** is every file in `apps`, `packages` and `plugins` that imports `react-native-reanimated`, plus the one that imports RN's legacy `Animated` and the one that uses `LayoutAnimationConfig`, read in full.
- **The mechanism claims** are read from the installed 4.7.1 package, not from the docs: `src/featureFlags/staticFlags.json`, `Common/cpp/reanimated/NativeModules/ReanimatedModuleProxy.cpp`, `Common/cpp/reanimated/CSS/InterpolatorRegistry.cpp`, `Common/cpp/reanimated/CSS/common/values/CSSKeyword.cpp`, `src/css/web/managers/CSSAnimationsManager.ts`, `src/css/web/managers/CSSTransitionsManager.ts` and `src/ReanimatedModule/js-reanimated/index.ts`.
- **The web numbers** are a controlled browser A/B, described under [Measured](#measured).
- **The native numbers quoted are this repo's own**, from [`phone-performance.md`](phone-performance.md). No new native measurement was taken: see [Limits](#limits).

Read [`profiling.md`](../agents/profiling.md) before re-measuring any of this, and [`shell-motion.md`](shell-motion.md), which already decided the desktop Frame's motion on the same grounds and reached the same conclusion about layout properties.

## What 4.7.1 can and cannot do

| Capability | Verified in the installed package |
| --- | --- |
| CSS animations and transitions on iOS, Android and web | Yes. `css.create`, `css.keyframes`, `animationName`, `transitionProperty` (`src/css/stylesheet/index.ts`). |
| On web, becomes real CSS | Yes. `CSSAnimationsManager` inserts a real `@keyframes` rule and sets `animation`; `CSSTransitionsManager` sets the element's own `transition`. |
| On native, avoids the per-frame Fabric commit | **No.** Same `performOperations` flush as `useAnimatedStyle`. `IOS_CSS_CORE_ANIMATION` and `ANDROID_CSS_PLATFORM_TRANSITIONS`, the flags that would hand an animation to CoreAnimation or to a platform transition, are both `false`. |
| Layout properties are interpolatable | Yes — `height`, `width`, `top`, `margin*`, `*Gap` and the rest are in `InterpolatorRegistry.cpp`. Being interpolatable does not make them cheap: each frame still lays out. |
| `height: 0` → `height: 'auto'` | **No.** `auto` is a `CSSKeyword`, and `CSSKeyword::interpolate` returns `progress < 0.5 ? from : to` — it snaps at the halfway point. A collapsible still has to measure its content. |
| Starts without a React render | Keyframe animations, yes: `animationName` plays as the view mounts. **Transitions, no** — `transitionProperty` needs a re-render to a new value to start. |
| Reduced motion | Not automatic on native. There is no `ReduceMotion.System` equivalent; the component must read `useReducedMotionNow()` and pass a different style, as `stacked-prose.tsx` already does. |
| Lifecycle callbacks | `onCSSAnimationEnd`, `onCSSTransitionEnd` and siblings exist, and are the replacement for a `withTiming` completion callback. |

Two places in the repo already use the CSS API, both for the same reason and both on native: `packages/kit/src/primitives/content/markdown/stacked-prose.tsx:18-23` and `packages/kit/src/primitives/content/markdown/arriving-marker.tsx:11-16`. Their comments record why. That migration is the measured precedent for batch 1 below.

## Measured

### Web mechanism A/B

`updatePropsDOM` in `src/ReanimatedModule/js-reanimated/index.ts` shows that on web Reanimated applies an animated style by writing inline styles on the DOM node, from the main thread, every frame — there is no UI thread on web. The probe models that arm faithfully (a `requestAnimationFrame` loop writing `element.style.<prop>` on 120 nodes) and compares it against the same 120 nodes animated by a real `@keyframes` rule, in the same page, same browser, same frame sampler.

Chromium 153.0.8010.12, 1280 × 900, no CPU throttle, 8-second windows, 120 animated nodes:

| | JS per-frame inline writes | Real CSS `@keyframes` |
| --- | ---: | ---: |
| `opacity`, headless — script time | 42.4 ms | **11.2 ms** |
| `opacity`, headless — total main-thread task time | **243.0 ms** | 568.9 ms |
| `opacity`, headless — style recalculation | **64.2 ms** | 262.6 ms |
| `transform`, headless — script time | 18.6 ms | **7.7 ms** |
| `transform`, headless — total main-thread task time | **137.8 ms** | 458.0 ms |
| `transform`, headful — script time | 48.6 ms | **11.4 ms** |
| `transform`, headful — total main-thread task time | **385.9 ms** | 628.7 ms |
| `transform`, headful — p95 frame interval | 18.4 ms | **18.3 ms** |
| `transform`, headful — frames over 25 ms | 1 of 472 | **0 of 480** |
| Layout events, every run | **0** | **0** |

Read it as three findings, not one:

- **CSS removes the JS cost.** Scripting falls about 4×, and most of what is left is the probe's own sampler. On web that JS is on the same thread as React, so removing it is removing contention with rendering.
- **CSS did not reduce total main-thread time in this environment; it raised it.** Chrome attributes a non-composited CSS animation's per-frame sampling to style recalculation, and 120 simultaneous animations is enough of it to show. The headful run, with the real compositor, moved the numbers but not the direction.
- **Neither arm dropped a frame, and neither laid out.** The frame intervals are the same to within the sampler's resolution; the CSS arm's single advantage was that it had no 148 ms outlier.

The honest reading: on web, CSS is the better place for this motion because it takes it off the thread React renders on and because it is the platform's own mechanism, not because it is cheaper in total. It is not a frame-rate fix.

### Native, from this repo's existing work

[`phone-performance.md`](phone-performance.md) measured the one CSS migration that has happened. The Markdown arriving-text fade used to step from a JS `requestAnimationFrame` loop with a `setState` per frame per run; as a CSS animation on one view it measured **5.5–20 fps → 38.7 fps** in a window with text arriving. That is a large, real win — but it is a win against *JS-driven* motion, not against a worklet, and it came with the move from animating text inside a paragraph to animating one view's opacity.

The same document's cause 4 is the other half of the lesson: the Conversation band's bars already step on the UI thread, and are still expensive, because each bar's style sets `height` and `top`. The property, not the API, is what costs.

## Inventory

Every animation in the app. "Driver" is what advances it; "Property" is what it sets.

### Panels, panes and the shell

| # | Where | What animates | Tech | Driver | Property | Recommendation |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `packages/client/src/features/frame/components/frame-pane/frame-pane.tsx:98` | A Frame pane opening, closing, reflowing | Shared value + `withTiming` | State change (`transitionKey`) | `width` + `opacity`, and a FLIP `translateX` for a pane that stays | **Keep the FLIP; drop the `width` path.** The file already does the right thing for a reflowing pane and the wrong thing for one that shows or hides. |
| 2 | `packages/client/src/features/frame/hooks/use-frame-offset.ts:68,86` | Frame parts sliding to a new offset | Shared value + `withTiming` | State change | `translateX` + `opacity` | **CSS transition.** Textbook fit: two transform/opacity properties, started by a re-render. |
| 3 | `packages/client/src/features/frame/scaffold/scaffold.tsx:84` | The page content's slide | via #2 | State change | `translateX` + `opacity` | Follows #2. |
| 4 | `packages/client/src/features/frame/scaffold/scaffold-workbench.tsx:59` | The Workbench panel's slide | via #2 | State change | `translateX` + `opacity` | Follows #2. |
| 5 | `packages/kit/src/primitives/overlays/sheet/sheet-slide.android.ts:55,131` | Android sheet pages sliding between places | Shared values + `withTiming` | State change (`slot`) | `translateX` | **Keep, or move with care.** Three shared values encode *which* pages travel, and `offsetAt` is a worklet over all three. CSS would need the from/to pair as rendered props. |
| 6 | `apps/universal-app/src/navigation/screen-layout.tsx:37` + `packages/client/src/features/frame/frame/connection-banner.tsx:60` | The phone banner following the native header height | **Legacy RN `Animated`** | `useAnimatedHeaderHeight()` from `expo-router/native-stack` | `translateY` | **Keep.** The only RN `Animated` left, and only because the navigator hands out an `Animated.AnimatedInterpolation`. Not a CSS candidate. |

### Sheets, dialogs, overlays, menus

| # | Where | What animates | Tech | Driver | Property | Recommendation |
| --- | --- | --- | --- | --- | --- | --- |
| 7 | `packages/kit/src/primitives/overlays/centred-overlay/centred-modal-motion.ts:5-13` | Scrim and card fading in and out | `FadeIn`/`FadeOut` layout animations | Mount / unmount | `opacity` | **Keep `exiting`; `entering` could be `animationName`.** An exit needs the view kept alive past unmount, which only a layout animation does. |
| 8 | `packages/client/src/features/connection/components/connection-banner/connection-banner.tsx:23-31` | Banner sliding down as it fades in | `Keyframe` layout animation | Mount / unmount | `opacity` + `translateY` | **Keep.** Same reason as #7. The comment already records that web is excluded because the web `entering` path leaves the view absolutely placed — which is itself the argument for CSS keyframes *on web only*. |
| 9 | `packages/client/src/features/feed/components/feed/feed-overlays.tsx:16-19` | Jump-to-latest appearing | `FadeIn` | Mount | `opacity` | **CSS keyframes.** Enter only, no exit (the comment says the old arrow is removed immediately), one property. Clean swap. |
| 10 | `packages/client/src/features/composer/components/composer/composer-call-buttons.tsx:21` | Call buttons appearing | `FadeIn` | Mount | `opacity` | **CSS keyframes.** As #9. |
| 11 | `packages/client/src/features/composer/components/composer/composer-conversation-surface.tsx:58,307` | The iOS conversation surface appearing | `FadeIn` | Mount | `opacity` | **CSS keyframes.** As #9. |
| 12 | `packages/client/src/lib/product/plugin-registry/draft-drawing-nodes.tsx:9-11` | A Plugin Draft's nodes fading in and out | `FadeIn`/`FadeOut` | Mount / unmount + a timer | `opacity` | Keep the exit; the enter can be CSS. |

### Collapsibles and expanding rows

| # | Where | What animates | Tech | Driver | Property | Recommendation |
| --- | --- | --- | --- | --- | --- | --- |
| 13 | `packages/kit/src/primitives/layout/collapsible/collapsible-native-motion.tsx:117` + `collapsible-content.native.tsx:40` | Tool-call cards, Feed disclosures, Workbench cards opening | Shared values + `withTiming`, over a measured height | State change (`open`) | **`height`** | **CSS transition on `height`, keeping the measurement.** Animating height is the cost and it stays; what goes is the whole `progress`/`unmount`/`runOnJS` dance, replaced by `transitionProperty: 'height'` plus `onCSSTransitionEnd`. `auto` will not work — see the capability table. |
| 14 | `packages/kit/src/primitives/layout/collapsible/collapsible-content.tsx:41` | The same on web | Already a CSS class (`transition-height duration-200`) | State change | `height` | **Already CSS.** It is the model for #13. |
| 15 | `packages/client/src/features/composer/hooks/use-todos-reveal.ts:15` | The Composer's Plan steps opening | Shared value + `withTiming` | State change (`expanded`) | **`height`** + `opacity` | **CSS transition.** Same shape as #13, and simpler: no unmount to coordinate. |
| 16 | `packages/client/src/features/changes/components/changes-files/file-fold.tsx` | A Changes file folding | React state + `Easing`, rows held in a map | State change | Row membership | **Keep.** The motion is which rows a virtualized list holds, not a style. |

### Composer

| # | Where | What animates | Tech | Driver | Property | Recommendation |
| --- | --- | --- | --- | --- | --- | --- |
| 17 | `packages/client/src/features/composer/components/composer/composer-conversation-controls-motion.ts:49` | Mic and speaker opening room beside End | Shared values + `withTiming` + `withDelay` | State change (call connects / ends) | **`width`**, **`marginRight`**, `overflow`, plus two `opacity` | **Reshape, then CSS.** Two layout properties and a negative margin, staggered. The stagger is `animationDelay`; the room is the problem, not the API. |
| 18 | `packages/client/src/features/composer/components/composer/composer-android-call-slot.tsx:17` | Android call controls opening out of the field | Shared value + `withTiming` | State change (`open`) | **`width`** | **Reshape, then CSS.** A clip plus a counter-translated child gives the same moving edge with no layout, as [`shell-motion.md`](shell-motion.md) sets out. |
| 19 | `packages/client/src/features/composer/components/composer/composer-conversation-glyph-motion.ts:26` | The primary button's call glyph crossfading | Shared value + `withTiming` | State change (`sendState`) | `opacity` | **CSS keyframes.** It already re-renders on the phase change, and it replays a one-shot fade — exactly `animationName`. |
| 20 | `packages/client/src/lib/product/glass-composer.tsx:42` | Home-indicator space following the keyboard | `useAnimatedStyle` over `useReanimatedKeyboardAnimation` | **Keyboard**, per frame | `paddingBottom` | **Keep the worklet; the property is the cost.** Not a CSS candidate — nothing re-renders per keyboard frame. |
| 21 | `packages/client/src/lib/product/screen/screen.tsx:48` | Screen content clearing the keyboard | Same | **Keyboard**, per frame | padding | **Keep.** As #20. |
| 22 | `packages/kit/src/primitives/scaffolds/pinned-footer/pinned-footer-keyboard.native.tsx:19` | A pinned footer riding the keyboard | Same | **Keyboard**, per frame | `paddingBottom` | **Keep.** As #20. |
| 23 | `packages/client/src/features/composer/components/composer/composer-draft-scroll.native.tsx:60` | The draft following the caret | Worklets + `scrollTo` | **Keyboard / selection events** | Scroll offset | **Keep.** Imperative scroll, not a style. |

### Feed

| # | Where | What animates | Tech | Driver | Property | Recommendation |
| --- | --- | --- | --- | --- | --- | --- |
| 24 | `packages/kit/src/primitives/content/markdown/stacked-prose.tsx:18` | Arriving text fading in | **Already CSS keyframes** | Mount | `opacity` | Done. The precedent. |
| 25 | `packages/kit/src/primitives/content/markdown/arriving-marker.tsx:11` | The arriving marker fading in | **Already CSS keyframes** | Mount | `opacity` | Done. |
| 26 | `packages/client/src/features/feed/components/shimmer-sweep.tsx:48` | The live title's shimmer, native | Shared value + `withRepeat` | Perpetual | `translateX` on a band and a counter-translated copy | **CSS keyframes, `animationIterationCount: 'infinite'`.** A perpetual linear loop is what keyframes are for, and the per-frame commit stays the same either way. |
| 27 | `packages/client/src/features/feed/components/shimmer-disclosure-title.tsx:27` | The same shimmer's chevron, web | `useAnimatedStyle` over #26's progress | Perpetual | `opacity` | **CSS keyframes.** The clearest web win in the inventory: a perpetual main-thread JS write per frame per visible row, which CSS removes. |
| 28 | `packages/client/src/features/feed/components/live-header/live-header.tsx:54` | The retry arrow turning | Shared value + `withRepeat` | Perpetual | `rotate` | **CSS keyframes.** As #26. |
| 29 | `packages/client/src/features/feed/components/feed/live-header-row.tsx:38,61` | The Working line fading out into reserved space | `FadeOut` + `LayoutAnimationConfig skipExiting` | Unmount | `opacity` | **Keep.** Exit, and it depends on the layout-animation config. |
| 30 | `packages/kit/src/primitives/status/orb/orb-frames.ts:46` | The Feed orb | `useFrameCallback` drawing Skia | Perpetual, UI thread | A Skia image | **Keep.** It draws a canvas, not a style. |

### Lists, rows and selection

| # | Where | What animates | Tech | Driver | Property | Recommendation |
| --- | --- | --- | --- | --- | --- | --- |
| 31 | `packages/client/src/features/sessions/components/sessions-list/sessions-list-row-motion.ts:8` | Rows fading in as the list reorders | `FadeIn` | Mount | `opacity` | **CSS keyframes.** Enter only. The leaving side already goes through a `closing` class (`web:transition-opacity`), so this halves a split mechanism. |
| 32 | `packages/client/src/features/sessions/components/session-row/session-row-logo.tsx:34` | A running Agent's logo turning | Shared value + `withRepeat`, gated by `useAnimatedReaction` on a focus shared value | Perpetual, paused off-screen | `rotate` | **CSS keyframes with `animationPlayState`.** The pause is the interesting part: `useSessionsLogoMotion` drives it from a shared value precisely to avoid a render, and `animationPlayState` would need a prop. Measure before and after. |
| 33 | `packages/kit/src/primitives/status/status-dot/blinking-dot.tsx:77` | Status dots pulsing | Shared value + `withRepeat` | Perpetual | `opacity` | **CSS keyframes, `alternate`, infinite.** Deletes an effect, a shared value and a `cancelAnimation`; one static style object instead. Highest code-to-benefit ratio in the kit. |
| 34 | `packages/kit/src/primitives/status/status-dot/status-pie.tsx:52` | The progress pie pulsing | via #33 | Perpetual | `opacity` | Follows #33. |
| 35 | `packages/kit/src/primitives/lists/list/list-move-zone.tsx:119` | Rows sliding aside during a drag | Shared value + `withTiming` | **Drag**, but as a re-rendered `offset` prop | `translateY` | **CSS transition.** Already renders per offset change — the comment says so — so a transition fits and the shared value goes. |
| 36 | `packages/kit/src/primitives/lists/list/list-drag-layer.tsx:36` | The lifted row following the pointer | `useAnimatedStyle` over ghost shared values | **Gesture**, per frame | `translateX`/`Y` | **Keep.** Pointer-driven. |
| 37 | `packages/client/src/features/sessions/components/sessions-list/sessions-list-rows.tsx:88` | The row surface wrapper | `Animated.View` carrying #31 | Mount | `opacity` | Follows #31. |

### Controls, status and loaders

| # | Where | What animates | Tech | Driver | Property | Recommendation |
| --- | --- | --- | --- | --- | --- | --- |
| 38 | `packages/kit/src/primitives/status/chevron/chevron.tsx:89` | Every disclosure chevron turning | `useDerivedValue` + `withTiming` | State change (`open`) | `rotate` | **CSS transition.** The single most common state-change animation in the app, one property, already re-renders on `open`. Two hooks become one style. |
| 39 | `packages/kit/src/primitives/actions/icon-button/pending-breath.tsx:30` | A pending control breathing | Shared value + `withRepeat` | Perpetual while pending | `opacity` + `scale` | **CSS keyframes, `alternate`.** As #33, and the reduced-motion branch is already explicit. |
| 40 | `packages/kit/src/primitives/actions/icon-button/icon-button-inset.tsx:201` | An icon button's glyph crossfading | Shared value + `withTiming` in `useLayoutEffect` | State change (`alternateIcon.visible`) | `opacity` ×2 | **CSS transition.** Two opposed opacities off one boolean that already re-renders. |
| 41 | `packages/kit/src/primitives/status/progress-bar/progress-bar-fill.tsx:35` | A progress bar filling | Shared value + `withSpring` (Material's spec) | Value change | **`width`** | **Keep for now.** A spring is not expressible as a CSS timing function, and the comment ties the constants to Compose's `ProgressAnimationSpec`. If the spring is negotiable, `scaleX` plus a transition is both cheaper and CSS. |
| 42 | `packages/kit/src/primitives/status/progress-bar/progress-bar-sweep.tsx:45` | The glint running along a fill | `useFrameCallback` | Perpetual, speed depends on the live fill width | `translateX` | **Keep.** It reads `fillWidth` every frame on purpose, so a mid-pass resize speeds the band up. CSS cannot. |
| 43 | `packages/kit/src/primitives/controls/search-field/search-field-motion.ts:53` | The search field growing out of its button | Shared value + `withSpring`, two dampings | State change (`open`) | **`width`**, **`right`**, `translateX`, `scale`, `rotate`, `opacity`, `display` | **Reshape, then decide.** The richest motion in the kit: five styles off one progress, two layout properties among them, and a spring whose damping differs opening and closing. A CSS transition cannot vary by direction off one declaration. Lowest priority, highest risk. |
| 44 | `packages/kit/src/primitives/controls/fader/fader-surface.tsx:58` | A fader's fill | Shared value + `withTiming` | Value change | **`height`/`width` as a percentage** | **Reshape, then CSS.** `scaleY`/`scaleX` off a transform origin gives the same fill with no layout. |
| 45 | `packages/kit/src/primitives/controls/fader/fader-drag.tsx` | The fader's drag | Gesture worklets | **Gesture** | — | **Keep.** |
| 46 | `packages/client/src/features/composer/components/composer-status/context-gauge.tsx:123` | The context gauge | `interpolateColor` at render time, SVG arcs | Value change | SVG stroke | **Keep.** Not animated per frame at all; `interpolateColor` is used as a pure function. |

### Conversation and voice

| # | Where | What animates | Tech | Driver | Property | Recommendation |
| --- | --- | --- | --- | --- | --- | --- |
| 47 | `packages/client/src/features/conversation/components/conversation-band/use-band-frame.ts:171` | The voice band's bars | `useFrameCallback` over a shared frame | **Audio levels**, per frame | **`height` + `top`** per bar | **Keep the worklet; fix the properties.** `phone-performance.md` cause 4 names this: about 30 bars each committing a layout per frame. `scaleY` is the fix, not CSS. |
| 48 | `packages/client/src/lib/product/session-voice-glow.tsx:109` | The glow's placement | `useAnimatedStyle` over keyboard clearance | **Keyboard** | `bottom` | **Keep.** Keyboard-driven. |
| 49 | `packages/kit/src/primitives/status/orb/orb-renderer.tsx` | The orb's drawing | Skia on the UI thread | Perpetual | A canvas | **Keep.** |

### Scroll-driven

| # | Where | What animates | Tech | Driver | Property | Recommendation |
| --- | --- | --- | --- | --- | --- | --- |
| 50 | `packages/kit/src/scroll-fade/scroll-fade-tracking.ts:40` and `scroll-fade-frame-view.tsx:101` | Every list's edge fade | `useScrollOffset` + `useAnimatedStyle` | **Scroll**, per frame | `opacity` | **Keep.** The textbook worklet case, and the comment says why: "scrolling never renders React". |
| 51 | `packages/client/src/features/sessions/components/simulator/use-frame-reveal.ts:21` | The Simulator frame cross-fading in | Shared value + `withTiming` | State change (`ready`) | `opacity` ×2 | **CSS transition.** Two opposed opacities off a boolean. |
| 52 | `packages/client/src/features/sessions/components/simulator/simulator-stage.tsx:75` | The loading spinner's half of #51 | via #51 | State change | `opacity` | Follows #51. |

## Ranked

Ranked by evidence of benefit, not by how neatly CSS fits. "JS/frame" is whether the JS thread does work per frame today.

| Rank | Change | Inventory # | JS/frame today | Why it ranks here | Risk | Effort |
| ---: | --- | --- | --- | --- | --- | --- |
| 1 | **Stop the voice band animating `height` + `top`** | 47 | No (UI thread) | ~30 views committing a layout per audio frame. This repo already measured it as a cause of the watchdog deadlock. `scaleY` removes the layout; the worklet stays. | Medium — the caps and middle are three stacked views. | M |
| 2 | **Stop the two call-control slots animating `width`** | 17, 18 | No | Layout per frame during the most visible motion on a phone. A clip plus counter-translation is the pattern `shell-motion.md` already proved on desktop. | Medium | M |
| 3 | **Stop the fader fill animating percentage `height`/`width`** | 44 | No | Same cost; `scaleY`/`scaleX` is a drop-in with a transform origin. | Low | S |
| 4 | **Chevron turn → CSS transition** | 38 | No | Highest instance count in the app; one property; already re-renders on `open`. Deletes two hooks from the most-mounted primitive there is. | Low | S |
| 5 | **Perpetual loops → CSS keyframes** | 26, 27, 28, 33, 34, 39 | 27 only, and on web per visible row | Removes the one measured per-frame JS cost (#27, web), and deletes six effect/shared-value/`cancelAnimation` triples. Native frame cost is unchanged — say so in the PR. | Low | M |
| 6 | **Frame part slides → CSS transition** | 2, 3, 4 | No | Pure transform + opacity off a `transitionKey` that already re-renders. The `useFrameOffset`/`sync`/`move`/`reset` machinery goes. | Low–Medium — interruption must retarget from the rendered position, which `shell-motion.md` warns about. | M |
| 7 | **Enter-only fades → CSS keyframes** | 9, 10, 11, 31, 37, 12-enter, 7-enter | No | Six `FadeIn` layout animations that never need the exit side. Small, independent, each reviewable alone. | Low | S |
| 8 | **Opposed-opacity crossfades → CSS transition** | 40, 51, 52, 19 | No | Boolean-driven, two properties, already re-render. | Low | S |
| 9 | **Collapsible native height → CSS transition** | 13, 15 | No | Keeps the layout cost but deletes the `progress`/`unmount`/`runOnJS` coordination, and converges with the web side (#14), which is already a CSS class. | Medium — unmount-after-close has to move to `onCSSTransitionEnd`. | M |
| 10 | **Drag-aside slide → CSS transition** | 35 | No | Already renders per offset; the shared value is redundant. | Low | S |
| 11 | **Frame pane show/hide `width`** | 1 | No | The reflow path is already FLIP and correct. Only the show/hide path animates `width`, and a 0-width pane has a shadow problem the comment records (#1703). | High | L |
| 12 | **Progress bar fill** | 41 | No | Needs the Material spring to be renegotiated first, or a `scaleX` reshape. | Medium | M |
| 13 | **Search field morph** | 43 | No | Five styles, two layout properties, direction-dependent damping. Do last, or not at all. | High | L |

Not ranked, and recommended to stay as they are: 5, 6, 8, 16, 20, 21, 22, 23, 29, 30, 36, 42, 45, 46, 48, 49, 50 — scroll, gesture, keyboard, audio, physics, Skia, exit animations, and the one legacy `Animated` the navigator forces.

## Proposed migration plan

Each batch is one PR, each independently revertable, and each carries before/after screenshots per [`pr-evidence.md`](../agents/pr-evidence.md) — appearance is proved by screenshots, not tests ([`storybook.md`](../agents/storybook.md)).

**Batch 0 — decide the premise.** Before any of this, settle whether to turn on `IOS_SYNCHRONOUSLY_UPDATE_UI_PROPS` and `ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS`. It is a `package.json` entry and a native rebuild, and it addresses the per-frame commit that neither API avoids. `phone-performance.md` cause 5 already names it, and `shell-motion.md` already warns that the flags have touch-detection caveats. If that flag lands, every ranking below shifts; if it does not, batches 1–3 are still the right first moves. **This is a question for the owner, not a change to make.**

**Batch 1 — layout properties (ranks 1–3).** The voice band, the two call slots, the fader fill. No API change at all: these stay worklets and change what they set. This is the batch with measured justification, and it should be measured again on a Release build, on a quiet machine, before and after.

**Batch 2 — the chevron (rank 4).** One primitive, one property, the widest blast radius in the kit. Ship it alone so a regression is unambiguous. It is also the batch that establishes the repo's CSS conventions: where the style object lives, how reduced motion is read, and how a `motionDuration` token reaches `transitionDuration`.

**Batch 3 — perpetual loops (rank 5).** Six animations, one shape. Lands the web win (#27) and deletes the most code. Keep `useReducedMotionNow()` branches exactly as they are; CSS gives nothing for free there.

**Batch 4 — enters and crossfades (ranks 7, 8, 10).** Ten small sites, mechanical, no coordination between them. Could be split further if review gets long.

**Batch 5 — the Frame slides (rank 6).** Needs the interruption behaviour thought through: a CSS transition retargeted mid-flight animates from the current computed value, which is what is wanted, but `shell-motion.md`'s warnings about committing and clearing styles apply.

**Batch 6 — collapsible height (rank 9).** Converges native with web. Needs `onCSSTransitionEnd` to take over from the `withTiming` completion callback, and needs the virtualized-list `syncLayout` path (`collapsible-snapped-content.tsx`) left alone.

**Deferred — ranks 11–13.** The frame pane's show/hide, the progress bar and the search field. Each needs a design decision first, not a mechanical change.

## Limits

- **No new native measurement.** A Release build on a leased simulator was in scope, and was not run: this Mac mini had a 15-minute load average of 53 and two other Sessions running XCUITest against their own simulators when the audit started. `profiling.md` is explicit that timings from a busy machine are not readable, and a build here would have contended with those Sessions. The native numbers quoted are this repo's own prior measurements, cited where used. **Batch 1 should not ship without a fresh before/after on a quiet machine.**
- **The web A/B is a model, not the app.** It reproduces the mechanism `_updatePropsJS` uses, with identical DOM in both arms, but it is 120 synthetic nodes, not the Feed. It supports the claim about where the work lands; it does not predict a frame rate.
- **The style-recalculation result is unexplained.** CSS keyframes raised main-thread style recalculation three to four times in every run, headless and headful. The likely reading is Chrome attributing per-frame animation sampling there, but it was not confirmed against a trace. Anyone relying on "CSS is cheaper on web" should confirm it first.
- **Reduced motion was not tested per candidate.** Every recommendation above assumes the existing `useReducedMotionNow()` / `ReduceMotion.System` behaviour is preserved by hand, because 4.7.1 gives no native equivalent. That is a review item for each batch, not an afterthought.
- **The inventory covers `apps`, `packages` and `plugins` as of `271554f9b`.** The in-repo Plugins draw no animations of their own.
