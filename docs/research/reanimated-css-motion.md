# Reanimated 4 CSS animations: what to move, and what moving actually buys

Researched 2026-12-18 at `271554f9b`, read-only. Installed `react-native-reanimated` is **4.7.1**, resolved from `packages/kit`, `packages/client` and `apps/universal-app` (catalog pin in `pnpm-workspace.yaml`). Nothing was changed.

## Short answer

The premise's native half does not survive contact with the installed package, and what replaces it is a sharper finding.

1. **Worklet motion already does no JS per frame on native.** A `useAnimatedStyle` driven by `withTiming` runs its updater on the UI thread. Moving it to `animationName` removes no per-frame JS, because there is none to remove.
2. **The App already removed the per-frame commit, for some properties.** `apps/universal-app/package.json:110-114` sets `IOS_SYNCHRONOUSLY_UPDATE_UI_PROPS` and `ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS` to `true` (added in `da796cb3c`, #2866). With them on, `performOperations` partitions each frame's updates by property name and writes the qualifying ones straight to the view, with no shadow-tree commit. `opacity`, `transform`, `backgroundColor`, every border colour and radius, the shadow props and `outline*` qualify (`Common/cpp/reanimated/Fabric/updates/SynchronousPropNames.h`). Layout properties do not.
3. **This is true of CSS and worklets alike.** `performOperations` merges `cssTransitionsRegistry_`, `animatedPropsRegistry_` and `cssAnimationsRegistry_` into one batch and partitions that (`ReanimatedModuleProxy.cpp:778-797`). CSS is not on a separate, cheaper path; it is in the same batch, judged by the same property list.
4. **So the lever is the property, not the API.** And one detail makes that sharper than it sounds: `performOperations` calls `partitionUpdates(..., /* allowPartialUpdates */ false)`, whose branch at `ReanimatedModuleProxy.cpp:133-147` sends **every** prop of a view through the commit as soon as **one** of them is not synchronous. Animating `height` and `opacity` together on one view therefore costs the commit for the opacity too.

Which gives the ranking below, in this order:

- **A. Stop animating layout properties.** Twelve animations in the app animate `height`, `width`, `top`/`bottom`/`right`, `margin*` or percentage sizes. Each one lays out every frame, on all three platforms, whichever API sets it — and each one drags any transform or opacity on the same view through the commit with it.
- **B. Move declarative, state-change motion to CSS** for the code it deletes, the web parity it buys, and the convergence with the eleven places that are already CSS classes. Not for native frame time: there is none to win. Each one is written out as a proposed style in [Proposed CSS, by location](#proposed-css-by-location).
- **C. Leave scroll-, gesture-, keyboard-, audio- and physics-driven motion as worklets.** CSS cannot express it.

## How this was verified, and what that covers

- **The inventory** is three sweeps, not one: every file importing `react-native-reanimated`; the one file importing React Native's legacy `Animated` and the one using `LayoutAnimationConfig`; and every file carrying a Tailwind `animate-*` or `transition-*` class, which is how the kit's overlays and the web tints already animate. All three are listed below. Animation that belongs to a dependency — the `expo-router/drawer` Drawer, Burnt's platform toasts, Sonner's web toasts, `ActivityIndicator` — is listed as such and not inventoried further.
- **The mechanism claims** are read from the installed 4.7.1 package, not from its documentation: `src/featureFlags/staticFlags.json`, `Common/cpp/reanimated/NativeModules/ReanimatedModuleProxy.cpp`, `Common/cpp/reanimated/Fabric/updates/SynchronousPropNames.h`, `Common/cpp/reanimated/Fabric/updates/PropsLayoutFilter.h`, `Common/cpp/reanimated/CSS/InterpolatorRegistry.cpp`, `Common/cpp/reanimated/CSS/common/values/CSSKeyword.cpp`, `src/css/web/managers/CSSAnimationsManager.ts`, `src/css/web/managers/CSSTransitionsManager.ts` and `src/ReanimatedModule/js-reanimated/index.ts`.
- **The web numbers** are a controlled browser A/B, below.
- **The native numbers quoted are this repo's own**, from [`phone-performance.md`](phone-performance.md). No new native measurement was taken: see [Limits](#limits).

Read [`profiling.md`](../agents/profiling.md) before re-measuring any of this, and [`shell-motion.md`](shell-motion.md), which decided the desktop Frame's motion on the same grounds and reached the same conclusion about layout properties.

## What 4.7.1 can and cannot do

| Capability | Verified in the installed package |
| --- | --- |
| CSS animations and transitions on iOS, Android and web | Yes. `css.create`, `css.keyframes`, `animationName`, `transitionProperty` (`src/css/stylesheet/index.ts`). |
| On web, becomes real CSS | Yes. `CSSAnimationsManager` inserts a real `@keyframes` rule and sets `animation`; `CSSTransitionsManager` sets the element's own `transition`. |
| On native, a cheaper path than `useAnimatedStyle` | **No.** Same merged batch, same partition by property name. `IOS_CSS_CORE_ANIMATION` and `ANDROID_CSS_PLATFORM_TRANSITIONS`, the flags that would hand an animation to CoreAnimation or a platform transition, are both `false` and are not overridable from `package.json` the way the synchronous-update flags are. |
| Transform and opacity skip the commit in this App | **Yes**, because the App sets the two synchronous-update flags. Not because of CSS. |
| Layout properties are interpolatable | Yes — `height`, `width`, `top`, `margin*`, `*Gap` and the rest are in `InterpolatorRegistry.cpp`. Interpolatable is not cheap: each frame lays out, and takes the view's other props into the commit with it. |
| `height: 0` → `height: 'auto'` | **No.** `auto` is a `CSSKeyword`, and `CSSKeyword::interpolate` returns `progress < 0.5 ? from : to` — it snaps halfway. A collapsible still has to measure its content. |
| Starts without a React render | Keyframes, yes: `animationName` plays as the view mounts. **Transitions, no** — a transition needs a re-render to a new value. |
| Plays an exit animation | **No.** Only a layout animation (`exiting`) keeps an unmounting view alive. Every `FadeOut`/`Keyframe` exit below has to stay. |
| Reduced motion | Not automatic on native. There is no `ReduceMotion.System` equivalent; the component reads `useReducedMotionNow()` and passes a different style, as `stacked-prose.tsx` does. |
| Lifecycle callbacks | `onCSSAnimationEnd`, `onCSSTransitionEnd` and siblings exist, and replace a `withTiming` completion callback. |

Two places already use the CSS API, both on native and both for the same reason: `packages/kit/src/primitives/content/markdown/stacked-prose.tsx:18-23` and `arriving-marker.tsx:11-16`. Their comments record why, and `arriving-run.web.tsx:7` is the web twin as a Tailwind class. That migration is the measured precedent for batch 2.

## Measured

### Web mechanism A/B

`updatePropsDOM` in `src/ReanimatedModule/js-reanimated/index.ts` shows that on web Reanimated applies an animated style by writing inline styles on the DOM node from the main thread every frame — there is no UI thread on web, and no synchronous-update flag to help. The probe models that arm faithfully (a `requestAnimationFrame` loop writing `element.style.<prop>` on 120 nodes) against the same 120 nodes animated by a real `@keyframes` rule: same page, same browser, same frame sampler, identical DOM in both arms.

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

Three findings, not one:

- **CSS removes the JS cost.** Scripting falls about 4×, and most of what remains is the probe's own sampler. On web that JS shares a thread with React, so removing it removes contention with rendering.
- **CSS did not reduce total main-thread time here; it raised it.** Chrome attributes a non-composited CSS animation's per-frame sampling to style recalculation, and 120 at once is enough of it to show. The headful run, with the real compositor, moved the numbers but not the direction.
- **Neither arm dropped a frame, and neither laid out.** Frame intervals matched to within the sampler's resolution; the CSS arm's one advantage was having no 148 ms outlier.

The honest reading: on web, CSS is the better home for this motion because it takes it off the thread React renders on and because it is the platform's own mechanism — not because it is cheaper in total, and not as a frame-rate fix.

### Native, from this repo's existing work

[`phone-performance.md`](phone-performance.md) measured the one CSS migration that has happened. The Markdown arriving-text fade used to step from a JS `requestAnimationFrame` loop with a `setState` per frame per run; as a CSS animation on one view it measured **5.5–20 fps → 38.7 fps** in a window with text arriving. A large, real win — but against *JS-driven* motion, not against a worklet, and it came with the move from animating text inside a paragraph to animating one view's opacity.

The same document's cause 4 is the other half: the Conversation band's bars already step on the UI thread, and are still expensive, because each bar's style sets `height` and `top`. Cause 5 says "the App does not set" the synchronous-update flags — that was true when it was written and **#2866 has since set them**, so cause 5 is closed for transform and opacity and still open for every layout property.

## Inventory

Every animation found by the three sweeps. Benefit, risk and effort are per row. "Driver" is what advances it; "Property" is what it sets, with layout properties in **bold** because those are the ones that cost.

### Frame: panes, the sidebar list and the Drawer

| # | Where | What animates | Tech | Driver | Property | Recommendation | Benefit | Risk | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `frame/components/frame-pane/frame-pane.tsx:98` | A Frame pane opening, closing, reflowing | Shared value + `withTiming` | State change (`transitionKey`) | **`width`** + `opacity`; `translateX` for a pane that stays | Keep the FLIP path; reshape the show/hide path | Removes a layout per frame, and stops the same view's `opacity` being dragged into the commit | High — a 0-width pane's unclipped native shadow is why the opacity is there (#1703, `frame-pane.tsx:95`) | L |
| 2 | `frame/hooks/use-frame-offset.ts:68,86` | Frame parts sliding to a new offset | Shared value + `withTiming` | State change | `translateX` + `opacity` | **Keep the worklet.** It is a FLIP: it adds the old offset to wherever the slide has got to, then eases to nought. A CSS transition cannot jump to that start without a second render, and a keyframe neither starts from the rendered position nor restarts when two slides share a distance (see [Proposed CSS](#frame-part-slides-rows-24)) | — | — | — |
| 3 | `frame/scaffold/scaffold.tsx:84` | The page content's slide | via #2 | State change | `translateX` + `opacity` | Follows #2 | — | — | — |
| 4 | `frame/scaffold/scaffold-workbench.tsx:59` | The Workbench column's slide | via #2 | State change | `translateX` + `opacity` | Follows #2 | — | — | — |
| 5 | `apps/universal-app/src/navigation/frame-navigator.tsx:15` | The compact window's Drawer opening | **`expo-router/drawer`** (React Navigation, its own Reanimated inside) | Gesture + state | Library-owned | **Keep.** Not ours to move; the iOS drawer's gesture implementation is recorded in [`shell-motion.md`](shell-motion.md) | — | — | — |
| 6 | `apps/universal-app/src/navigation/screen-layout.tsx:37` + `frame/frame/connection-banner.tsx:60` | The phone banner following the native header height | **Legacy RN `Animated`** | `useAnimatedHeaderHeight()` | `translateY` | **Keep.** The only legacy `Animated` left, and only because the navigator hands out an `Animated.AnimatedInterpolation` | — | — | — |

### Sheets, dialogs, modals, popovers and menus

The kit's web overlays already animate as Tailwind classes, so most of this section is "already CSS" rather than a candidate. Native overlays are `@expo/ui` sheets or layout animations.

| # | Where | What animates | Tech | Driver | Property | Recommendation | Benefit | Risk | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 7 | `overlays/menu/menu-styles.ts:24` | A desktop menu opening | **Tailwind class** (`web:animate-in fade-in-0 slide-in-from-top-1`) | Radix open state | `opacity` + `translateY` | **Already CSS**, web only | — | — | — |
| 8 | `overlays/menu/context-menu.tsx:77` | A context menu opening | **Tailwind class** | Radix open state | `opacity` + `translateY` | **Already CSS**, web only | — | — | — |
| 9 | `fields/field-picker/field-picker-select-content.tsx:48` | A select popover opening | **Tailwind class** (adds `zoom-in-95`) | Radix open state | `opacity` + `transform` | **Already CSS**, web only | — | — | — |
| 10 | `overlays/dialog/dialog-body.tsx:14,17` | A dialog opening; its close button's hover | **Tailwind class** | Open state; hover | `opacity` + `translateY` | **Already CSS**, web only | — | — | — |
| 11 | `overlays/alert/alert.tsx:20` | An alert opening | **Tailwind class** (`zoom-in-95`) | Open state | `opacity` + `transform` | **Already CSS**, web only | — | — | — |
| 12 | `overlays/sheet/sheet-modal.tsx:39` | A web sheet opening | **Tailwind class** | Open state | `opacity` + `translateY` | **Already CSS**, web only | — | — | — |
| 13 | `overlays/centred-overlay/centred-modal.tsx:61` | The web scrim fading in | **Tailwind class** | Open state | `opacity` | **Already CSS**, web only | — | — | — |
| 14 | `overlays/centred-overlay/centred-modal-motion.ts:5-13` | The phone scrim and card fading | `FadeIn`/`FadeOut` layout animations | Mount / unmount | `opacity` | Keep `exiting`; `entering` could be `animationName` | Native parity with #13; halves a split mechanism | Low | S |
| 15 | `overlays/sheet/sheet-slide.android.ts:55,131` | Android sheet pages sliding between places | Shared values + `withTiming` | State change (`slot`) | `translateX` | **CSS keyframes, one per travelling page.** The pair of places is already decided in a render, an interrupted slide already starts again from the place it was going to, which is how a replaced keyframe behaves, and `onCSSAnimationEnd` replaces the `runOnJS(settle)` | Deletes three shared values, `offsetAt` and the worklet completion; no native frame-time change | Medium — the keyframes must be dropped once settled, or a resize replays the last slide | M |
| 16 | `connection/components/connection-banner/connection-banner.tsx:23-31` | The Connection banner sliding down as it fades | `Keyframe` layout animation | Mount / unmount | `opacity` + `translateY` | **Keep on native; CSS keyframes would fix web.** The comment records that web is excluded because the web `entering` path leaves the view absolutely placed | Web parity, which it does not have today | Low | S |
| 17 | `lib/product/plugin-registry/draft-drawing-nodes.tsx:9-11` | A Plugin Draft's nodes fading | `FadeIn`/`FadeOut` | Mount / unmount + a timer | `opacity` | Keep the exit; the enter can be CSS | Deletes one of two mechanisms | Low | S |

### Toasts and banners

| # | Where | What animates | Tech | Driver | Property | Recommendation | Benefit | Risk | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 18 | `overlays/toast/toaster.tsx:20` | Web toasts entering and leaving | **Sonner's own CSS**, through Burnt's web Toaster | Toast queue | Library-owned | **Keep.** Already CSS, and not ours | — | — | — |
| 19 | `overlays/toast/toaster.native.tsx:2` | Phone toasts | **Burnt** — the platform's own toast; the root Toaster draws nothing on native | — | Platform-owned | **Keep.** Nothing to migrate | — | — | — |

The Connection banner is the one banner with motion of its own; it is row 16, above.

### Collapsibles and expanding cards

| # | Where | What animates | Tech | Driver | Property | Recommendation | Benefit | Risk | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 21 | `layout/collapsible/collapsible-native-motion.tsx:117` + `collapsible-content.native.tsx:40` | Tool call cards, Feed disclosures and Workbench sections opening on a phone | Shared values + `withTiming`, over a measured height | State change (`open`) | **`height`** | **CSS transition on `height`, keeping the measurement** | Deletes the `progress`/`unmount`/`runOnJS` coordination and converges with #22; the layout cost stays | Medium — unmount-after-close moves to `onCSSTransitionEnd`; leave the virtualized `collapsible-snapped-content.tsx` path alone; `auto` will not work | M |
| 22 | `layout/collapsible/collapsible-content.tsx:41` | The same on web | **Tailwind class** (`transition-height duration-200 … motion-reduce:transition-none`) | State change | `height` | **Already CSS.** The model for #21 | — | — | — |
| 23 | `composer/hooks/use-todos-reveal.ts:15` | The Composer's Todo list steps opening | Shared value + `withTiming` | State change (`expanded`) | **`height`** + `opacity` | **CSS transition** | The clearest instance of finding 4: the `opacity` on the same view is only in the commit because the `height` is | Low — no unmount to coordinate | S |
| 24 | `changes/components/changes-files/file-fold.tsx` | A Changes file folding | React state + `Easing`, rows held in a map | State change | Row membership | **Keep.** The motion is which rows a virtualized list holds, not a style | — | — | — |

### Composer

| # | Where | What animates | Tech | Driver | Property | Recommendation | Benefit | Risk | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 | `composer/components/composer/composer-conversation-controls-motion.ts:49` | Mic and speaker opening room beside End | Shared values + `withTiming` + `withDelay` | State change (call connects / ends) | **`width`**, **`marginRight`**, `overflow` + two `opacity` | **Reshape, then CSS.** The stagger becomes `animationDelay` | Removes a layout per frame from the most visible phone motion, and frees the two opacities from the commit | Medium — a negative margin gives the row's gap back | M |
| 26 | `composer/components/composer/composer-android-call-slot.tsx:17` | Android call controls opening out of the field | Shared value + `withTiming` | State change (`open`) | **`width`** | **Reshape, then CSS.** A clip plus a counter-translated child, the pattern [`shell-motion.md`](shell-motion.md) sets out | As #25 | Medium | M |
| 27 | `composer/components/composer/composer-conversation-glyph-motion.ts:26` | The primary button's call glyph crossfading | Shared value + `withTiming` | State change (`sendState`) | `opacity` | **CSS keyframes.** It re-renders on the phase change and replays a one-shot fade | Deletes a shared value and a ref; web parity | Low | S |
| 28 | `lib/product/glass-composer.tsx:42` | Home-indicator space following the keyboard | `useAnimatedStyle` over `useReanimatedKeyboardAnimation` | **Keyboard**, per frame | **`paddingBottom`** | **Keep the worklet; the property is the cost.** Nothing re-renders per keyboard frame, so CSS cannot start | Would be a layout per keyboard frame removed, if a transform could replace it | — | — |
| 29 | `lib/product/screen/screen.tsx:48` | Screen content clearing the keyboard | Same | **Keyboard**, per frame | **padding** | **Keep.** As #28 | — | — | — |
| 30 | `scaffolds/pinned-footer/pinned-footer-keyboard.native.tsx:19` | A pinned footer riding the keyboard | Same | **Keyboard**, per frame | **`paddingBottom`** | **Keep.** As #28 | — | — | — |
| 31 | `composer/components/composer/composer-draft-scroll.native.tsx:60` | The draft following the caret | Worklets + `scrollTo` | **Keyboard / selection events** | Scroll offset | **Keep.** Imperative scroll, not a style | — | — | — |

### Feed

| # | Where | What animates | Tech | Driver | Property | Recommendation | Benefit | Risk | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 32 | `content/markdown/stacked-prose.tsx:18` | Arriving text fading in, native | **Already CSS keyframes** | Mount | `opacity` | Done. The precedent | — | — | — |
| 33 | `content/markdown/arriving-marker.tsx:11` | The arriving marker fading in | **Already CSS keyframes** | Mount | `opacity` | Done | — | — | — |
| 34 | `content/markdown/arriving-run.web.tsx:7` | The same on web | **Tailwind class** | Mount | `opacity` | **Already CSS** | — | — | — |
| 35 | `feed/components/shimmer-sweep.tsx:48` | The live title's shimmer, native | Shared value + `withRepeat` | Perpetual | `translateX` on a band and a counter-translated copy | **CSS keyframes, infinite** | No native frame-time change; deletes an effect, a shared value and a `cancelAnimation` | Low | S |
| 36 | `feed/components/shimmer-disclosure-title.tsx:27` | The same shimmer's chevron, web | `useAnimatedStyle` over #35's progress | Perpetual | `opacity` | **CSS keyframes** | The clearest web win in the inventory: a perpetual main-thread JS write per frame per visible row, which CSS removes | Low | S |
| 37 | `feed/components/live-header/live-header.tsx:54` | The retry arrow turning | Shared value + `withRepeat` | Perpetual | `rotate` | **CSS keyframes** | As #35 | Low | S |
| 38 | `feed/components/feed/live-header-row.tsx:38,61` | The Working line fading out into reserved space | `FadeOut` + `LayoutAnimationConfig skipExiting` | Unmount | `opacity` | **Keep.** An exit, and it depends on the layout-animation config | — | — | — |
| 39 | `status/orb/orb-frames.ts:46` | The Feed orb | `useFrameCallback` drawing Skia | Perpetual, UI thread | A Skia image | **Keep.** It draws a canvas, not a style | — | — | — |

### Lists, rows, selection and tints

| # | Where | What animates | Tech | Driver | Property | Recommendation | Benefit | Risk | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 40 | `sessions/components/sessions-list/sessions-list-row-motion.ts:8` | Rows fading in as the list reorders | `FadeIn` | Mount | `opacity` | **CSS keyframes** | The leaving side is already a `web:transition-opacity` class in the same file, so this halves a split mechanism | Low | S |
| 41 | `kit/src/motion.ts:47` (`tintTransitionClassName`, 25 call sites) | Hover, pressed and selected tints — rows, rail tiles, menu rows, pills | **Tailwind class** (`web:transition-colors duration-150`) | Hover / press / selection | `background-color` | **Already CSS**, and web only by design: "a finger's tint follows the touch, with nothing to cross" | — | — | — |
| 42 | `sessions/components/session-row/session-row-logo.tsx:34` | A running Agent's logo turning | Shared value + `withRepeat`, gated by `useAnimatedReaction` on a focus shared value | Perpetual, paused off-screen | `rotate` | **CSS keyframes with `animationPlayState`** | Deletes the shared value and the reaction | Medium — `useSessionsLogoMotion` drives the pause from a shared value precisely to avoid a render on focus change; `animationPlayState` needs a prop. Measure before and after | M |
| 43 | `status/status-dot/blinking-dot.tsx:77` | Status dots pulsing | Shared value + `withRepeat` | Perpetual | `opacity` | **CSS keyframes, `alternate`, infinite** | Highest code-to-benefit ratio in the kit: an effect, a shared value and a `cancelAnimation` become one static style object | Low | S |
| 44 | `status/status-dot/status-pie.tsx:52` | The progress pie pulsing | via #43 | Perpetual | `opacity` | Follows #43 | As #43 | Low | S |
| 45 | `lists/list/list-move-zone.tsx:119` | Rows sliding aside during a drag | Shared value + `withTiming` | **Drag**, but as a re-rendered `offset` prop | `translateY` | **CSS transition.** The comment says it already renders per offset change, so the shared value is redundant | Deletes a hook; web parity | Low | S |
| 46 | `lists/list/list-drag-layer.tsx:36` | The lifted row following the pointer | `useAnimatedStyle` over ghost shared values | **Gesture**, per frame | `translateX`/`Y` | **Keep.** Pointer-driven | — | — | — |
| 47 | `sessions/components/sessions-list/sessions-list-rows.tsx:88` | The row surface wrapper | `Animated.View` carrying #40 | Mount | `opacity` | Follows #40 | As #40 | Low | S |

### Loaders, progress and controls

| # | Where | What animates | Tech | Driver | Property | Recommendation | Benefit | Risk | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 48 | `status/skeleton/skeleton.tsx:45` | Skeleton rows pulsing | **Tailwind class** (`motion-safe:animate-pulse`) | Perpetual while loading | `opacity` | **Already CSS** on web; on native Uniwind resolves the class, so nothing to move | — | — | — |
| 49 | `status/spinner/spinner.tsx` | Every spinner | **`ActivityIndicator`** — the platform's own | Perpetual | Platform-owned | **Keep.** Not a Reanimated animation at all | — | — | — |
| 50 | `status/chevron/chevron.tsx:89` | Every disclosure chevron turning | `useDerivedValue` + `withTiming` | State change (`open`) | `rotate` | **CSS transition** | The most-instantiated state-change animation in the app; one property; already re-renders on `open`. Two hooks become one style in the most-mounted primitive there is | Low | S |
| 51 | `actions/icon-button/pending-breath.tsx:30` | A pending control breathing | Shared value + `withRepeat` | Perpetual while pending | `opacity` + `scale` | **CSS keyframes, `alternate`** | As #43; the reduced-motion branch is already explicit | Low | S |
| 52 | `actions/icon-button/icon-button-inset.tsx:201` | An icon button's glyph crossfading | Shared value + `withTiming` in `useLayoutEffect` | State change (`alternateIcon.visible`) | `opacity` ×2 | **CSS transition** | Two opposed opacities off a boolean that already re-renders | Low | S |
| 53 | `status/progress-bar/progress-bar-fill.tsx:35` | A progress bar filling | Shared value + `withSpring` (Material's spec) | Value change | **`width`** | **Keep for now, or reshape.** A spring is not a CSS timing function, and the comment ties the constants to Compose's `ProgressAnimationSpec` | `scaleX` would remove a layout per frame — but it changes the agreed motion | Medium — the spring is a design decision, not an implementation detail | M |
| 54 | `status/progress-bar/progress-bar-sweep.tsx:45` | The glint running along a fill | `useFrameCallback` | Perpetual; speed depends on the live fill width | `translateX` | **Keep.** It reads `fillWidth` every frame on purpose, so a mid-pass resize speeds the band up. CSS cannot | — | — | — |
| 55 | `controls/search-field/search-field-motion.ts:53` | The search field growing out of its button | Shared value + `withSpring`, two dampings | State change (`open`) | **`width`**, **`right`**, `translateX`, `scale`, `rotate`, `opacity`, `display` | **Reshape, then decide.** Five styles off one progress, two layout properties among them, and a spring whose damping differs opening and closing — which one CSS declaration cannot express | Removing the two layout properties would free the other five from the commit | High — the richest motion in the kit, and `display` is in the layout set too | L |
| 56 | `controls/fader/fader-surface.tsx:58` | A fader's fill | Shared value + `withTiming` | Value change | **percentage `height`/`width`** | **Reshape, then CSS.** A clip that translates, with the fill counter-translated inside it at full size. Not `scaleX`/`scaleY`: the fill can be a gradient, which a scale would squash | Removes a layout per frame | Low–Medium | S |
| 57 | `controls/fader/fader-drag.tsx` | The fader's drag | Gesture worklets | **Gesture** | — | **Keep** | — | — | — |
| 58 | `composer/components/composer-status/context-gauge.tsx:123` | The context gauge | `interpolateColor` at render time, SVG arcs | Value change | SVG stroke | **Keep.** Not animated per frame at all; `interpolateColor` is used as a pure function | — | — | — |
| 59 | `content/diagram/diagram-artwork.tsx:51` | — | `web:cursor-zoom-in` is a cursor, not an animation | — | — | Not an animation; listed because the class sweep found it | — | — | — |

### Conversation and voice

| # | Where | What animates | Tech | Driver | Property | Recommendation | Benefit | Risk | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 60 | `conversation/components/conversation-band/use-band-frame.ts:171` | The voice band's bars | `useFrameCallback` over a shared frame | **Audio levels**, per frame | **`height` + `top`** per bar | **Keep the worklet; fix the properties.** `phone-performance.md` cause 4 names this | About 30 views each committing a layout per audio frame, removed. The largest single win in the inventory | Medium — the caps and middle are three stacked views per bar | M |
| 61 | `lib/product/session-voice-glow.tsx:109` | The glow's placement | `useAnimatedStyle` over keyboard clearance | **Keyboard** | **`bottom`** | **Keep.** Keyboard-driven, so CSS cannot start it | — | — | — |
| 62 | `status/orb/orb-renderer.tsx` | The orb's drawing | Skia on the UI thread | Perpetual | A canvas | **Keep** | — | — | — |

### Scroll-driven, and the Simulator

| # | Where | What animates | Tech | Driver | Property | Recommendation | Benefit | Risk | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 63 | `scroll-fade/scroll-fade-tracking.ts:40` + `scroll-fade-frame-view.tsx:101` | Every list's edge fade | `useScrollOffset` + `useAnimatedStyle` | **Scroll**, per frame | `opacity` | **Keep.** The textbook worklet case, and the comment says why: "scrolling never renders React" | — | — | — |
| 64 | `sessions/components/simulator/use-frame-reveal.ts:21` | The Simulator frame cross-fading in | Shared value + `withTiming` | State change (`ready`) | `opacity` ×2 | **CSS transition** | Two opposed opacities off a boolean | Low | S |
| 65 | `sessions/components/simulator/simulator-stage.tsx:75` | The loading spinner's half of #64 | via #64 | State change | `opacity` | Follows #64 | As #64 | Low | S |

## Ranked

Ranked by evidence of benefit, not by how neatly CSS fits.

| Rank | Change | Rows | Costs a commit + layout per frame today | Why it ranks here | Risk | Effort |
| ---: | --- | --- | :-: | --- | --- | --- |
| 1 | **Voice band: `height` + `top` → `scaleY`** | 60 | Yes | ~30 views laying out per audio frame, already named in this repo as a cause of the watchdog deadlock. No API change: the worklet stays | Medium | M |
| 2 | **Call controls: `width`/`marginRight` → clip + counter-translate** | 25, 26 | Yes | Layout per frame during the most visible motion on a phone, and it drags two opacities into the commit with it | Medium | M |
| 3 | **Todo list reveal: `height` → CSS transition** | 23 | Yes | Smallest of the layout-property fixes and the clearest illustration of finding 4 | Low | S |
| 4 | **Fader fill: percentage size → translated clip** | 56 | Yes | Same cost; a clip keeps the gradient whole where a scale would squash it | Low–Medium | S |
| 5 | **Chevron turn → CSS transition** | 50 | No | Highest instance count in the app; one property; already re-renders. The batch that sets the repo's CSS conventions | Low | S |
| 6 | **Perpetual loops → CSS keyframes** | 35, 36, 37, 43, 44, 51 | No | Lands the one measured per-frame JS cost (#36, web) and deletes six effect / shared-value / `cancelAnimation` triples. Native frame cost unchanged — say so in the PR | Low | M |
| 7 | **Android sheet page slide → CSS keyframes** | 15 | No | The pair of places is already a render-time fact, and its interruption rule is already a keyframe restart's; three shared values and a worklet go | Medium | M |
| 8 | **Enter-only fades and crossfades → CSS** | 14, 16, 17, 27, 40, 47, 52, 64, 65 | No | Nine sites, mechanical, each reviewable alone; converges native with the eleven overlays that are already CSS classes | Low | M |
| 9 | **Collapsible native height → CSS transition** | 21 | Yes, and stays so | Keeps the layout cost but deletes the coordination and converges with #22, already a CSS class | Medium | M |
| 10 | **Drag-aside slide → CSS transition** | 45 | No | Already renders per offset; the shared value is redundant | Low | S |
| 11 | **Logo spin → CSS keyframes + `animationPlayState`** | 42 | No | Needs the off-screen pause to survive becoming a prop | Medium | M |
| 12 | **Frame pane show/hide `width`** | 1 | Yes | The reflow path is already FLIP and correct; only show/hide animates `width`, and a 0-width pane has the #1703 shadow problem | High | L |
| 13 | **Progress bar fill** | 53 | Yes | Needs the Material spring renegotiated, or a `scaleX` reshape that changes the motion | Medium | M |
| 14 | **Search field morph** | 55 | Yes | Five styles, three layout properties counting `display`, direction-dependent damping. Last, or not at all | High | L |

Recommended to stay as they are: rows 2, 3, 4, 5, 6, 18, 19, 22, 24, 28, 29, 30, 31, 32, 33, 34, 38, 39, 41, 46, 48, 49, 54, 57, 58, 59, 60 (worklet), 61, 62, 63 — scroll, gesture, keyboard, audio, physics, Skia, exits, the platform's own loaders and toasts, the library's Drawer, and the eleven places already animating as CSS.

## Proposed CSS, by location

What each migrating row would become in 4.7.1's CSS API: where it is, what it does today, the proposed style, and the gain to expect. The snippets are sketches for a reviewer to judge the shape by, not code to paste; they use the API as read from the installed package (`transitionProperty`, `transitionTimingFunction`, `animationName`, `animationPlayState`, `animationFillMode`, `onCSSTransitionEnd`, `onCSSAnimationEnd`, and `cubicBezier` and `steps` from `react-native-reanimated`). Panels, sheets, drawers and disclosure come first, as the brief asked.

Four rules hold for every snippet:

- **A transition needs a render; a keyframe needs new content.** A transition runs only when a render gives the property a new value, and never on mount. A keyframe animation starts on mount, and restarts only when its keyframes change: the native `CSSAnimationsManager` names inline keyframes by `JSON.stringify` of their content and keeps a running animation whose name is unchanged.
- **Reduced motion is by hand.** Each site reads `useReducedMotionNow()` and passes `transitionDuration: 0` or no `animationName`, in place of `ReduceMotion.System`. Where an end callback matters, the reduced branch does the end work itself rather than rely on a zero-length transition reporting its end.
- **Curves are spelled out.** `withTiming`'s default curve, `Easing.inOut(Easing.quad)`, is `cubicBezier(0.45, 0, 0.55, 1)`; CSS's own default, `ease`, is a different curve. `easingCurve` in `motion.ts` already holds its tokens as control points, so `cubicBezier(x1, y1, x2, y2)` takes them as `stacked-prose.tsx` does.
- **Exits stay layout animations.** No CSS animation keeps an unmounting view alive.

### Disclosure

#### The chevron (row 50)

`packages/kit/src/primitives/status/chevron/chevron.tsx:97`. Today every chevron with an `open` prop makes a `useDerivedValue` that runs `withTiming` towards 90° or 0°, and a `useAnimatedStyle` that turns it into `rotate`: two shared values and a mapper per mounted chevron, open or not.

```tsx
const turnEasing = cubicBezier(0.45, 0, 0.55, 1);

function Turning({ open, children }: TurningProps): React.JSX.Element {
  const reduced = useReducedMotionNow();

  return (
    <Animated.View
      className="shrink-0"
      style={{
        transform: [{ rotate: `${open ? quarterTurnDegrees : 0}deg` }],
        transitionProperty: 'transform',
        transitionDuration: reduced ? 0 : motionDuration.enter,
        transitionTimingFunction: turnEasing,
      }}
    >
      {children}
    </Animated.View>
  );
}
```

Expected gain: no native frame-time change, since `rotate` already skips the commit. The gain is per mount: a chevron at rest holds a plain style instead of two shared values and a mapper, and every tool card, Feed disclosure and Workbench section has one. On web the turn becomes the element's own `transition` instead of a per-frame inline write. Unmeasured; the render-count and mount-time tools in [`profiling.md`](../agents/profiling.md) are how to measure it.

#### Collapsible content on a phone (row 21)

`packages/kit/src/primitives/layout/collapsible/collapsible-native-motion.tsx` and `collapsible-content.native.tsx:40`. Today a shared `height` holds the measured content height and a shared `progress` runs `withTiming` between 0 and 1; the style is `height × progress`; closing calls `runOnJS(unmount)` from the timing's completion; the first measurement starts the opening.

```tsx
const heightEasing = cubicBezier(0.45, 0, 0.55, 1);

function NativeHeight({ open, measured, toggling, onSettled, children }: NativeHeightProps) {
  const reduced = useReducedMotionNow();

  return (
    <Animated.View
      style={{
        height: open ? measured : 0,
        overflow: 'hidden',
        transitionProperty: 'height',
        transitionDuration: reduced || !toggling ? 0 : duration,
        transitionTimingFunction: heightEasing,
      }}
      onCSSTransitionEnd={onSettled}
    >
      {children}
    </Animated.View>
  );
}
```

`measured` becomes React state set from the inner view's `onLayout`, which costs one render on the first measurement; a first open renders at height 0, measures, and the new height starts the transition. `toggling` is true from an `open` change until `onSettled`, so content that grows while open, such as a streaming tool output, follows at once as it does today instead of easing over 200 ms. `onSettled` unmounts after a close unless `forceMount`; under reduced motion the component unmounts directly. The virtualized `collapsible-snapped-content.tsx` path is left alone.

Expected gain: none on frame time — `height` lays out every frame whichever API sets it, and that stays. The gain is code and convergence: the `progress`/`unmount`/`runOnJS`/`cancelAnimation` coordination goes, and the native path takes the same shape as the web's, which is already a CSS `transition-height` class (row 22).

#### The Composer's Todo list (row 23)

`packages/client/src/features/composer/hooks/use-todos-reveal.ts:15`. Today a shared value runs `withTiming(expanded ? stepsHeight : 0)` with `Easing.out(Easing.cubic)`, and the style sets that `height`, with `opacity` 0 only once the height reaches 0.

```ts
const revealEasing = cubicBezier(0.33, 1, 0.68, 1);

function revealStyle(expanded: boolean, stepsHeight: number) {
  return {
    height: expanded ? stepsHeight : 0,
    opacity: expanded ? 1 : 0,
    transitionProperty: ['height', 'opacity'],
    transitionDuration: 200,
    transitionTimingFunction: [revealEasing, steps(1, expanded ? 'jump-start' : 'jump-end')],
  } as const;
}
```

The `steps` curve keeps today's behaviour exactly: opacity jumps to 1 on the first frame of an opening and to 0 on the last frame of a closing.

Expected gain: the shared value, the effect and the `cancelAnimation` go, and the hook returns a plain style. No frame-time change — the `height` stays, and with it the commit for the `opacity` beside it (finding 4). Removing the `height` would need a clip-and-translate reshape, which changes how the list reveals and is not proposed.

### Sheets, modals and banners

#### The Android sheet's page slide (row 15)

`packages/kit/src/primitives/overlays/sheet/sheet-slide.android.ts:55`. Today three shared values hold the place being left, the place being gone to and a `withTiming` progress; every page runs the `offsetAt` worklet over all three; the timing's completion calls `runOnJS(settle)`, which swaps a pushed page's placeholder for its rows.

```ts
const standardEasing = cubicBezier(0.4, 0, 0.2, 1);

function pageStyle(index: number, places: Places, settled: boolean, width: number) {
  const restAt = Math.sign(index - places.to) * width;
  const travels = !settled && (index === places.from || index === places.to);

  if (!travels) return { transform: [{ translateX: restAt }] };

  const startAt = index === places.to ? Math.sign(index - places.from) * width : 0;

  return {
    transform: [{ translateX: restAt }],
    animationName: {
      from: { transform: [{ translateX: startAt }] },
      to: { transform: [{ translateX: restAt }] },
    },
    animationDuration: 300,
    animationTimingFunction: standardEasing,
  };
}
```

Both travelling pages get keyframes, and the page arriving sets `onCSSAnimationEnd={settle}`. Two consecutive slides can never give a page identical keyframes, because its start or rest changes with each new pair, so every slide restarts. An interrupted slide starts again from the place it was going to — which is the rule the file's own comment already states for the worklet. The keyframes must be dropped once `settled`, or a rotation, which changes `width` and so the content, replays the last slide.

Expected gain: three shared values, `offsetAt` and the worklet completion go; no native frame-time change, since `translateX` already skips the commit. Android-only, so the proof is an emulator recording.

#### The centred modal's fade in (row 14)

`packages/kit/src/primitives/overlays/centred-overlay/centred-modal-motion.ts:5-13`. Today the scrim enters with `FadeIn.duration(200)`, the card with `FadeIn.delay(50)` at the default 300 ms, and both exit with `FadeOut.duration(150)`.

```ts
const fadeIn = { from: { opacity: 0 }, to: { opacity: 1 } };

export const scrimEntering = { animationName: fadeIn, animationDuration: motionDuration.enter };

export const cardEntering = {
  animationName: fadeIn,
  animationDuration: 300,
  animationDelay: motionDuration.enterDelay,
  animationFillMode: 'backwards',
} as const;
```

`modalExiting` stays as the `exiting` layout animation. `animationFillMode: 'backwards'` holds the card transparent through its delay, as `FadeIn`'s delay does.

Expected gain: native and web enter the same way, since the web scrim is already a CSS `fade-in` class (row 13). Small. The risk to check first is a CSS animation and an `exiting` layout animation on one view; that combination is not exercised anywhere in the repo yet.

#### The Connection banner (row 16)

`packages/client/src/features/connection/components/connection-banner/connection-banner.tsx:23`. Today a `Keyframe` slides the banner 8 points down as it fades in, and another reverses it on exit, and web is excluded because the web `entering` path leaves the view absolutely placed.

```ts
const enter = {
  animationName: {
    from: { opacity: 0, transform: [{ translateY: -slide }] },
    to: { opacity: 1, transform: [{ translateY: 0 }] },
  },
  animationDuration: motionDuration.enter,
};
```

Native keeps both `Keyframe`s; web takes `enter` as a style, which becomes a real `@keyframes` rule. Expected gain: the banner animates on web, which it does not do today.

#### A Plugin Draft's nodes (row 17)

`packages/client/src/lib/product/plugin-registry/draft-drawing-nodes.tsx:9-11`. Today `FadeIn` enters and `FadeOut` exits. Proposed: the same `fadeIn` keyframes as row 14 for the enter; the `FadeOut` stays. Expected gain: one of the two mechanisms goes; nothing on frame time.

### Panels and drawers

#### Frame part slides (rows 2–4)

`packages/client/src/features/frame/hooks/use-frame-offset.ts:68`. **Stays a worklet.** On native it is a FLIP: on a new `transitionKey` it adds the old offset minus the new to the shift *wherever the shift has got to*, then eases to nought. Each CSS form fails one of those:

- A transition cannot jump to the start offset in the same render it eases from; it would need a render at the start with `transitionDuration: 0`, then a second render to nought — the commit-then-clear dance [`shell-motion.md`](shell-motion.md) warns about.
- A keyframe from `translateX: delta` to `0` starts from `delta`, not from where an interrupted slide has reached, and does not restart when two consecutive slides cover the same distance, because its content is the same.

Web already has its own path, `use-frame-offset.web.ts`, which reads the element's rendered transform and plays Web Animations from it, so there is no web gain to win either.

#### The Frame pane's show and hide (row 1), and the Drawer (row 5)

The pane's `width` is a layout problem, not an API one, and ranks 12 for the #1703 shadow reason already given. The compact window's Drawer is `expo-router/drawer`'s and gesture-driven. Neither has a CSS proposal.

#### The call controls opening (rows 25 and 26)

`composer-conversation-controls-motion.ts:49` and `composer-android-call-slot.tsx:17`. Today `withTiming` animates `width` and `marginRight` (with `withDelay` for the stagger) and two opacities. Proposed, after the reshape to a fixed-width clip whose child counter-translates:

```ts
function controlStyle(open: boolean, travel: number, delay: number) {
  return {
    opacity: open ? 1 : 0,
    transform: [{ translateX: open ? 0 : travel }],
    transitionProperty: ['opacity', 'transform'],
    transitionDuration: motionDuration.enter,
    transitionDelay: open ? delay : 0,
  } as const;
}
```

Expected gain: the reshape is what removes a layout per frame from the most visible phone motion and frees both opacities from the commit; the CSS step after it removes the shared values and turns the `withDelay` stagger into `transitionDelay`. The reshape has to give back the row's gap, which the negative margin does today.

### The rest, by shape

| Rows | Where | Today | Proposed CSS | Expected gain |
| --- | --- | --- | --- | --- |
| 43, 44 | `status-dot/blinking-dot.tsx:77`, `status-pie.tsx:52` | `withRepeat(withTiming(dimmedOpacity), -1, true)` in an effect, with `cancelAnimation` | `animationName: { from: { opacity: 1 }, to: { opacity: dimmedOpacity } }`, `animationDuration: blinkMilliseconds`, `animationIterationCount: 'infinite'`, `animationDirection: 'alternate'`; no `animationName` when not blinking | An effect, a shared value and a mapper per dot become one constant style object |
| 51 | `icon-button/pending-breath.tsx:30` | `withRepeat` of a phase driving `opacity` and `scale`, easing back to rest when inactive | Keyframes on `opacity` and `scale` (opacity only under reduced motion), `alternate`, `infinite`, `cubicBezier(0.37, 0, 0.63, 1)` for `Easing.inOut(Easing.sin)` | As rows 43–44. Removing the animation snaps to rest rather than easing back; a `transition` on the same properties would restore the ease |
| 35, 36 | `feed/components/shimmer-sweep.tsx:48`, `shimmer-disclosure-title.tsx:27` | One `withRepeat` progress, linear, drives the band's `translateX`, the counter-translated copy's, and on web the chevron's `opacity` | Three keyframe animations of one duration, `linear`, `infinite`; `animationPlayState: 'paused'` while hidden or in the background | On web, removes a perpetual per-frame main-thread write per visible row — the one measured JS cost in this audit. The band and the copy must start in the same commit to stay in step; check that before relying on it |
| 37, 42 | `live-header/live-header.tsx:54`, `session-row/session-row-logo.tsx:34` | `withRepeat` of `rotate`; the logo pauses off-screen through a `useAnimatedReaction` on a focus shared value | `animationName: { from: { transform: [{ rotate: '0deg' }] }, to: { transform: [{ rotate: '360deg' }] } }`, `linear`, `infinite`; the logo adds `animationPlayState` | Deletes the shared value, and for the logo the reaction. The logo's pause becomes a prop and so a render on focus change, which the shared value exists to avoid: measure before and after |
| 27 | `composer-conversation-glyph-motion.ts:26` | On a call-phase change, a ref compares phases and replays a fade from 0 | Keyframes from `opacity: 0` keyed on the phase pair, so a new crossing has new content and restarts | Deletes a shared value and a ref; web parity |
| 52 | `icon-button/icon-button-inset.tsx:201` | `withTiming` of one progress in a layout effect, read as two opposed opacities | Each glyph sets `opacity` from `alternateIcon.visible` with `transitionProperty: 'opacity'`, `motionDuration.exit` and `easingCurve.standard` | Two mappers go; the boolean already re-renders |
| 64, 65 | `simulator/use-frame-reveal.ts:21`, `simulator-stage.tsx:75` | One progress, two opposed opacities, reset to 0 on a new `revealKey` | A keyframe fade-in on the frame keyed by `revealKey`; the spinner's opacity as a transition | As row 52 |
| 40, 47 | `sessions-list/sessions-list-row-motion.ts:8`, `sessions-list-rows.tsx:88` | `FadeIn` on mount; the leaving side is already a `web:transition-opacity` class | The `fadeIn` keyframes from row 14 | One mechanism in the file instead of two |
| 45 | `lists/list/list-move-zone.tsx:119` | A shared value runs `withTiming` to each new `offset` prop | `transform: [{ translateY: offset }]` with `transitionProperty: 'transform'` and today's `slideTiming` | Deletes the hook. A transition retargets from where an interrupted one has reached, which this needs and row 2 could not use, because here the destination is the only input |
| 56 | `controls/fader/fader-surface.tsx:58` | `withTiming` of a share, set as a percentage `height` or `width`; snaps while a value is pending | A full-size clip translated by `(1 − share)` of the track with the fill counter-translated inside it; `transitionProperty: 'transform'`, `transitionDuration: hasPendingValue ? 0 : fillTiming.duration` | Removes a layout per frame. Needs the track's size, which `onLayout` gives |

## Suggested batches

A sketch for sequencing, not a committed plan — specs live in GitHub Issues ([AGENTS.md](../../AGENTS.md)). One PR each, each independently revertable, each carrying before/after screenshots per [`pr-evidence.md`](../agents/pr-evidence.md), because appearance is proved by screenshots and not by tests ([`storybook.md`](../agents/storybook.md)).

1. **Layout properties (ranks 1–4).** No API change at all: these stay worklets and change what they set. The batch with measured justification. Measure before and after on a Release build on a quiet machine.
2. **The chevron (rank 5), alone.** Widest blast radius in the kit, so a regression is unambiguous — and it is where the repo decides where a CSS style object lives, how `useReducedMotionNow()` is read, and how a `motionDuration` token reaches `transitionDuration`.
3. **Perpetual loops (rank 6).** Six animations, one shape, and the web win.
4. **Enters and crossfades (ranks 8, 10).** Ten small sites, no coordination between them.
5. **The Android sheet slide (rank 7).** Android-only, so it needs an emulator recording per [`android-emulator.md`](../agents/android-emulator.md), and an interrupted push and pop checked by hand.
6. **Collapsible height (rank 9).** Converges native with web; `onCSSTransitionEnd` takes over from the `withTiming` completion callback.
7. **Deferred (ranks 11–14).** Each needs a design decision first, not a mechanical change.

Reduced motion is a review item in every batch, not an afterthought: 4.7.1 gives no native `ReduceMotion.System` equivalent for CSS, so each migrated site has to keep its existing branch by hand.

## Limits

- **No new native measurement.** A Release build on a leased simulator was in scope and was not run. When the audit started this Mac mini had a 15-minute load average of 53 with two other Sessions running XCUITest against their own simulators; [`profiling.md`](../agents/profiling.md) is explicit that timings from a busy machine are not readable, and a build here would have contended with those Sessions. No lease was taken, because the build it was for was not started. The native figures quoted are this repo's prior measurements, cited where used. **Batch 1 should not ship without a fresh before/after on a quiet machine.**
- **The web A/B is a model, not the app.** It reproduces the mechanism `_updatePropsJS` uses, with identical DOM in both arms, but it is 120 synthetic nodes, not the Feed. It supports the claim about where the work lands; it does not predict a frame rate.
- **The style-recalculation result is unexplained.** CSS keyframes raised main-thread style recalculation three to four times in every run, headless and headful. The likely reading is Chrome attributing per-frame animation sampling there, but it was not confirmed against a trace. Anyone relying on "CSS is cheaper on web" should confirm it first.
- **The synchronous-update finding is read from source, not measured.** That the App sets both flags is a fact in `package.json`; that transform and opacity therefore skip the commit is read from `partitionUpdates` and `SynchronousPropNames.h`. It was not confirmed on a device, and [`shell-motion.md`](shell-motion.md) notes the flags have touch-detection caveats worth watching for.
- **Scope.** `apps`, `packages` and `plugins` at `271554f9b`. The in-repo Plugins draw no animations of their own.
