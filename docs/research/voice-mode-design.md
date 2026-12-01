# Conversation look: how a live Conversation should look on a phone

Researched 2026-12-01 for #2796. The question is how Argo should look while a Conversation runs, so that it reads as modern and calm, says "a Conversation is live" at a glance, and keeps the Feed on screen. This covers the look and what it costs to draw. It does not cover the audio pipeline, which `docs/research/voice-mode.md` and ADR-0064 own.

Short answer: draw one small living shape in the Composer with a Skia shader, drive it from the native loudness value on the UI thread, and add light around the Composer card only as a cheap second layer. A whole-screen glow is the most striking option and the most expensive one, and nothing about Argo needs it.

## How to read this

Each claim is marked.

- **Seen** means I looked at it myself: the two screen recordings' frames, this repo's code and ADRs, and the local copies of Apple's HIG pages in the `apple-design` skill.
- **Read** means a research agent opened the vendor's own page on 2026-12-01 and reported what it says. I did not open those pages again.
- **Secondary** means only press coverage supports it.
- **Inference** is my reading, not something a source states.
- **Estimate** is a guess at effort, not a measurement.

Things nobody could verify are listed at the end.

## 1. The two recordings

Source: Session "Cloud conversation screen recordings" (57379dc6), now archived. Its three recordings, extracted frames and analysis are copied to `/tmp/argo-voice-study/`: `recordings/` holds the videos, `frames/` the stills and contact sheets (`sheetA1.jpg`, `sg1.jpg`, `sgl.jpg`, `sgs.jpg`), and `notes.md` the Session's own write-up. That folder is outside the repo and is not kept across a restart, and the recordings are too large and too personal to commit. All of this is Seen. The recordings have no sound, so nothing here proves that a visual follows loudness.

**Claude (63 s and 6 s).**

- The whole screen signals whose turn it is. Blue light rises from the bottom and the mic button fills blue while the person speaks. A thin orange line hugs the screen's rounded edge while Claude speaks. A soft orange orb sits mid-screen while it thinks.
- Chrome is four controls in one row (add, model, speaker, close) plus the mic above them. There is no timer and no state label except a brief "Thinking…".
- The person's words build as a centred italic line above the mic, then land as a bubble.
- Closing drops into the ordinary chat with the same messages. The voice screen is a temporary view of the same thread.

**Gemini Live (47 s).**

- One element moves: a pill about 110 pt wide in the middle of the bottom row. Everything else is flat black.
- The pill is filled from the bottom by a liquid with a wavy top. It lies almost flat in silence and rises into one or two soft humps with the voice. The humps change about ten times a second.
- Colour stays in one hue. Saturated blue with a violet streak is Gemini, pale ice-blue is the person.
- Five controls sit in the row: add, camera, the pill, mic, close. No timer, no label.

**What the earlier Session concluded, and I agree.** Gemini's design is a short step from Argo's, because Argo already has a band in the Composer. Claude's full takeover does not fit, because Argo's Feed also shows the Agent's work.

## 2. What other products do

All Read unless marked.

| Product | Signal | Thread stays visible | Controls | Timer |
|---|---|---|---|---|
| ChatGPT Voice | Not described in OpenAI's pages | Yes. GPT-Live "works inside a ChatGPT chat, with spoken responses appearing alongside streamed text" ([release notes](https://help.openai.com/en/articles/6825453-chatgpt-release-notes), 8 Jul 2026) | Mic mute, exit, `+` to attach ([Voice FAQ](https://help.openai.com/en/articles/8400625-voice-mode-faq)) | None found |
| Gemini Live | Liquid pill (Seen) | Yes. Live "now opens immediately and inline" ([I/O 2026 recap](https://blog.google/innovation-and-ai/technology/ai/google-io-2026-all-our-announcements/)) | Add, camera, mic, close (Seen). Captions toggle at top right, persisted ([help](https://support.google.com/gemini/answer/15274899)) | None (Seen) |
| Claude | Screen-edge light (Seen) | Transcript "is saved in your chat history" ([help](https://support.claude.com/en/articles/11101966-use-voice-mode)) | Add, model, speaker, close (Seen) | None (Seen) |
| Siri | "an elegant glowing light that wraps around the edge of the screen when active" ([Apple, Oct 2024](https://www.apple.com/newsroom/2024/10/apple-intelligence-is-available-today-on-iphone-ipad-and-mac/)). One research agent reported Apple's iOS 18 feature sheet saying it "responsively animates with the sound of your voice"; a second agent got a 404 for that file, so treat it as unverified | iOS 27 adds a Siri app with chat-style history ([Apple, Jun 2026](https://www.apple.com/newsroom/2026/06/apple-unveils-next-generation-of-apple-intelligence-siri-ai-and-more/)) | None on the glow | None |
| Copilot | Microsoft is removing the animated Mico character from Copilot Voice ([retired features FAQ](https://support.microsoft.com/en-us/microsoft-365-copilot/frequently-asked-questions-about-retired-copilot-features), search snippet only) | Not found | Not found | Not found |
| Alexa+ | Over 30 "Alexicons" animate on the light bar to match tone ([Amazon](https://www.aboutamazon.com/news/devices/new-alexa-plus-amazon-devices), snippet) | Cards, not a transcript | Not found | Not found |

Meta AI, Perplexity, Pi, Grok, Hume, Nothing and Samsung publish nothing a primary source could confirm about how their voice screens look.

**What is converging (Inference from the rows above).**

- Voice moved into the thread. ChatGPT did it in 2026, Gemini made Live inline in May 2026, Claude keeps the transcript in the chat, and Siri gained a chat-style app. This matches Argo's rule that the Feed stays.
- One ambient signal, not a dashboard. Either one small shape (Gemini) or light at the edge (Siri, Claude).
- Almost no chrome. Four or five flat controls, extras behind a plus.
- No product shows a call timer. Argo is the only one with it on screen.

**What looks dated (Inference).** A full-screen orb that hides the thread (ChatGPT retires Advanced and Standard voice on 11 Dec 2026, Read). A character or mascot for the voice (Mico). A row of equaliser bars, which reads as a 2010s recording app next to any of the above. Argo's current band is that row of bars.

## 3. The design thinking

### Google

- **Material 3 Expressive.** Google's own summary is "Expressive design makes you feel something", built from "color, shape, size, motion, and containment". It rests on 46 studies with more than 18,000 participants, in which people found key elements up to four times faster. Google also reports the limits. Breaking familiar patterns hurt, "a strong minority preferred calmer designs", and the advice is "don't sacrifice core functionality" ([design.google](https://design.google/library/expressive-material-design-google-research), Read).
- **Motion physics.** M3 Expressive replaces easing curves and durations with springs. Spatial springs (position, size, corner radius) may overshoot. Effects springs (colour, opacity) should not. There are two schemes, Expressive for hero moments and Standard, with little bounce, for utilitarian products ([M3 blog](https://m3.material.io/blog/m3-expressive-motion-theming), Read).
- **Gemini's visual language.** Gradients have "sharp, almost opaque leading edges that diffuse at the tail". "Movement in Gemini is not merely decorative". Radial ripples signal listening and speech, and the circle stands for "simplicity, harmony, and comfort" ([design.google](https://design.google/library/gemini-ai-visual-design), Read).
- **The 2026 Gemini redesign**, which Google calls "Neural Expressive", brought "fluid animations, vibrant colors, new typography and haptic feedback", and Live became part of the main app so people switch between typing and talking "without missing a beat" ([blog.google](https://blog.google/innovation-and-ai/products/gemini-app/next-evolution-gemini-app/), 19 May 2026, Read).
- Google has published no post on its method for the Live voice visuals, and no primary page describes the pill. The pill is known only from the recording and from press.

In plain words: Google wants shape and motion to carry feeling, but only where they also explain state. A shape that moves must be telling you something, such as who is speaking. Its gradients have a direction, a bright front and a fading tail, so they read as something happening and not as wallpaper. And its own research says a calm option must exist.

### Apple

All Seen, in the skill's HIG copies.

- `motion.md › Best practices`: "Add motion purposefully, supporting the experience without overshadowing it." and "Make motion optional. … it's essential to avoid using it as the only way to communicate important information."
- `motion.md › Providing feedback`: "In apps, generally avoid adding motion to UI interactions that occur frequently."
- `materials.md › Liquid Glass`: glass "forms a distinct functional layer for controls and navigation elements" above the content layer, and "Don't use Liquid Glass in the content layer."
- `color.md › Liquid Glass color`: "Apply color sparingly … reserve it for elements that truly benefit from emphasis, such as status indicators or primary actions."
- `siri.md` was revised for Siri AI on 2026-06-08. It covers what apps say to Siri and gives no guidance on the glow. Apple has published no design rationale for the glow beyond the newsroom line above.
- `live-activities.md`: a Live Activity suits "tasks and events that have a defined beginning and end", which a Conversation is. That is where a timer belongs when Argo is in the background. It is out of scope here.

In plain words: Apple puts light and glass on the control layer, never in the content. A Conversation's glow belongs on the Composer, which is a control, and not over the Feed, which is content. Colour is for status, and this is a status.

## 4. Accessibility

- **Reduce Motion** (Seen, `accessibility.md`): "ensure your app or game responds by reducing automatic and repetitive animations, including zooming, scaling, and peripheral motion", and prefer "replacing transitions in x-, y-, and z-axes with fades" and "avoiding animating into and out of blurs". A voice shape is automatic and repetitive. An edge glow is peripheral motion by definition.
- **Colour alone** (Seen, `accessibility.md`): "people who are color blind may have particular difficulty with pairings such as red-green and blue-orange. Offer visual indicators, like distinct shapes or icons, in addition to color". Argo's band already uses orange (`speech`) for the person and blue (`info`) for the Agent, which is exactly the pairing Apple names. So the two voices must also differ in shape or position. WCAG 1.4.1 says the same ([W3C](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html), Read).
- **Moving content** (Read): WCAG 2.2.2 requires a way to pause, stop or hide content that moves for more than five seconds beside other content, unless it is essential ([W3C](https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html)). Inference: the shape should rest when nobody speaks, which also saves power.
- **Contrast** (Read): WCAG 1.4.11 asks 3:1 for graphics needed to understand the interface ([W3C](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)). Inference: a dim glow cannot be the only sign of state. The mic button and a spoken accessibility label must carry it too.
- **Flashing** (Read): no more than three flashes a second, WCAG 2.3.1 ([W3C](https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html)). Inference: loudness must be smoothed before it drives brightness. Raw speech levels flicker faster than that.
- **Captions**: Argo already meets this. The Feed is the transcript (ADR-0064), so no captions switch is needed.

## 5. What Argo has today

All Seen.

- **The band.** `conversation-band.tsx` draws about 30 `Animated.View` bars, each with an animated `height`, `top` and `backgroundColor`. The frame step runs on the UI thread, but `docs/research/phone-performance.md` (cause 4 and 5) found that each bar's style goes through a Fabric commit and a layout pass per frame, because `IOS_SYNCHRONOUSLY_UPDATE_UI_PROPS` is off. The same report traces the watchdog crash to per-frame layouts like these.
- **The colours.** `use-band-frame.ts` reads five tokens: `speech` for the person, `info` for the Agent, `tertiary` for quiet, `warning` and `danger` for trouble.
- **The states.** `band-state.ts` maps the Conversation to connecting, listening, talking, thinking, reconnecting, blocked and muted.
- **The loudness.** Branch `argo/mellow-lantern-eea2ce` (#2790) adds the `ArgoConversationLevels` Expo module. It reads the peer connection's stats on a native timer about ten times a second and calls a worklet on the UI runtime, which writes a shared value. No JS runs per reading. It gives one level for the microphone and one for the voice, with no spectrum. The module has an `ios` folder only, so Android has no native levels yet.
- **Skia is already used for a living shape.** `packages/kit/src/primitives/status/orb` draws the Feed's Orb with Skia from a UI-thread worklet, has six states, morphs between them, and holds a still frame under Reduce Motion (`useReducedMotionNow`). It is the pattern to copy.
- **The timer** re-renders once a second on the JS thread, and the performance report lists it among the things that keep running.
- **The Composer redesign** (`/tmp/argo-composer-designs/final/`) fixes every button at 36 pt, flat `#404040`, with the context ring as the only colour.

What this means for the design (Inference): the shape gets two numbers at 10 Hz and must look alive from that. It needs smoothing between readings and its own slow drift, and it cannot show frequencies. A liquid surface suits that input well. A spectrum of bars does not, which is why today's bars all move as one.

## 6. How to draw it

Read, unless marked.

| Option | Thread | Driven by a shared value with no JS | GPU cost | Reduce Motion | Size | Verdict for Argo |
|---|---|---|---|---|---|---|
| React Native Skia shader (SkSL `RuntimeEffect`, uniforms from a derived value) | UI thread on Skia 2.x, a native pool on 3.x | Yes | Low for a small canvas, grows with area and blur | The app gates it | Already shipped for Charts | **Use this** |
| Skia paths (`Path.interpolate`) | Same | Yes | Lowest | The app gates it | Already shipped | Good fallback if the shader is too hot |
| Rive (`@rive-app/react-native`, Nitro) | Native | Not documented. A shared-value listener is an open PR | Unmeasured | Not documented | 2.0 MB npm, binary size not found | No. A second renderer and an editor, and the UI-thread drive is unproven |
| Lottie | Unstated | `progress` only, a fixed timeline | Low | Not documented | 295 KB npm | No. It cannot follow a voice |
| `expo-gl` with Three.js | JS drives GL | No | High | The app gates it | Not found | No. It puts the JS thread back in the loop |
| SwiftUI `MeshGradient` or Metal shader in an Expo view | Native | Needs a custom module | Low | The app gates it | No JS | Only if Skia misses the heat budget |
| Android AGSL `RuntimeShader` (API 33+) in a Compose view | Native | Needs a custom module | A `RenderEffect` always draws offscreen | The app gates it | No JS | Same |
| Reanimated views only | UI thread | Yes | Grows with the number of views | Honoured by default | Nothing new | A pulse only. This is what the bars are today |

Details that decide it.

- **Skia takes shared values directly** and "an animation frame costs no React render, no work on the JS thread" ([Skia canvas docs](https://wcandillon.github.io/react-native-skia/docs/canvas/overview/)). A canvas whose values do not change is drawn once and kept. Inference: a quiet Conversation can cost nothing if the clock stops.
- **One canvas replaces 30 animated views.** Inference from the performance report: this removes the per-frame commits and layouts the bars cause, which is the largest gain available.
- **Argo is on Skia 2.14** and stays there until `victory-native` supports 3.x (ADR-0028). Skia 2 draws on the UI thread with Ganesh. Skia 3 draws on a native pool with Graphite ([migration guide](https://wcandillon.github.io/react-native-skia/docs/getting-started/migration/)). The shader source is the same on both.
- **Skia has no frame-rate cap.** The canvas presents at the display rate, 120 Hz on ProMotion. Inference: step the time uniform at 30 or 60 Hz so the canvas has nothing new to draw in between. This needs measuring on a device.
- **Blur is the expensive part.** A blur is an offscreen pass sized by its radius (Inference, supported by Android's note that a `RenderEffect` always draws offscreen, [Compose docs](https://developer.android.com/develop/ui/compose/graphics/draw/modifiers)). Compute softness inside the shader with a smooth falloff, or draw at low resolution and scale up. Never animate a blur radius.
- **A transparent canvas over other views is a known trap on Android.** A translucent `SurfaceView` punches out the views beneath it, so Skia falls back to `TextureView`, which adds a copy and a frame of latency (Skia canvas docs). This matters only for a glow laid over the Feed.
- **A screen-edge glow needs the screen's corner radius.** React Native exposes no public value for it (Inference, not verified). Claude and Siri are native apps. Argo would have to keep a table per device, or keep the glow off the corners.
- **Reduce Motion is the app's job.** Skia does not honour it. `useReducedMotionNow` in the kit already follows changes while the App is open.
- **Heat.** iOS reports `ProcessInfo.thermalState`, and the crash logs in the performance report show `serious`. Low Power Mode caps the display at 60 Hz ([Apple](https://support.apple.com/101604)). Inference: hold the shape still when the thermal state is `serious` or worse.

## 7. ADRs

None of the three options contradicts an ADR. These are the ones each touches.

- **ADR-0064.** "Mobile needs … its own drawing of the Conversation." This is that drawing. The Feed stays the transcript in all three options, and the person's live words stay as partial Feed rows.
- **ADR-0028.** "Skia draws `Canvas` and every other 2D canvas", with colours from tokens through `useNativeTheme`, and web loads CanvasKit only when used. A Skia shape follows it. Rive, Lottie, or a SwiftUI and Compose view would each **contradict ADR-0028** by adding a second renderer, and I do not recommend them.
- **ADR-0026.** Colours come from the existing `speech`, `info` and `tertiary` roles. A glow needs lighter and darker steps of those, derived in the shader, not new raw colours.
- **ADR-0020.** The Composer is Argo-drawn content, so a custom shape is allowed.
- **ADR-0017.** A Skia component on web needs a loader boundary like the Orb's.
- **ADR-0003.** The look reads the Conversation's existing state. It needs no new machine.

One documented rule the brief overrides: `docs/agents/paper.md` says Paper boards are light only. The brief asks for dark, as the Composer redesign boards were, so the boards are dark.

## 8. Recommendation

The owner rejected this round on 2026-12-01. Section 10 replaces it. It stays here as the record of what was offered.

**Option 3, the hybrid, built in two steps.**

1. A compact living shape in the Composer's button row, drawn by one small Skia canvas with one SkSL shader. Loudness sets the height of the liquid, the speaker sets its colour and which side it leans toward, and a slow drift keeps it alive between readings.
2. A soft halo on the Composer card's edge in the speaker's colour. Draw it as a static gradient layer and animate only its opacity, so it costs no shader and no blur.

Why this one.

- It is the cheapest thing that reads as alive. The canvas is about 1% of the screen's area. Option 2 fills the screen.
- It is the simplest bar: plus, context ring, shape, mic, end. Camera, Photos, Files, typing, the speaker and the timer go behind the plus.
- It gives the Feed the most room. The Composer shrinks to one row.
- It answers the colour-blind problem with position. The shape leans toward the context ring when the Agent speaks and toward the mic when the person does.
- It follows Apple's layer rule. All the light stays on the control.

Move the timer behind the plus. No other product shows one, and it removes a JS render every second.

What I would not do: a whole-screen aurora over the Feed. It is the best-looking still image of the three. It is also peripheral motion that Reduce Motion must switch off, it draws the largest area on a phone that already runs hot, it needs the Android `TextureView` path, and it puts colour on content.

## 9. The three options drawn

Paper page "Conversation · living look · options · #2796", exported to `/tmp/argo-voice-designs/`. Each board shows idle, listening, speaking, quiet, the plus menu and a reduced-motion variant on 393 × 852 dark phones. The effort figures are estimates for one agent, including stories and tests, and not including device tuning.

| | Option 1, living band | Option 2, edge aurora | Option 3, hybrid |
|---|---|---|---|
| File | `OPTION-1-living-band.png` | `OPTION-2-edge-aurora.png` | `OPTION-3-hybrid-pill-and-halo.png` |
| Signal | One liquid shape, 329 × 32 pt, in the band above the buttons | A pool of light under the Composer for the person, a line round the whole screen edge for the Agent | A liquid pill, 137 × 36 pt, in the button row, plus a halo on the Composer's edge |
| Composer | Band and one button row | Unchanged: text row and button row | One row |
| Timer | Beside the mic | Centred in the button row | Behind the plus |
| Not colour alone | The liquid leans toward the context ring or the mic | A line for the Agent, a pool for the person | The liquid leans, as in Option 1 |
| Reduced motion | Still tint and the state in words | Steady border and the state beside the timer | Still tint, the state in words, steady border |
| Drawn area | About 3% of the screen | The whole screen | About 1.5% of the screen |
| Estimate | 4 to 6 days | 7 to 10 days | 5 to 7 days |
| Main risk | Lowest. It sits where the bars are today | Heat, the corner radius, Android's canvas path, colour on content | The one-row layout hides the text field, so typing needs the morph |

## 10. Round 2: a Siri-like glow from the bottom

The owner rejected all three round 1 options as drawn. His direction: no shape inside the bar, a glow that rises from the bottom around and under the Composer, no screen-edge wrap, and a glow closer to Siri's. Also one border on the context ring, ghost-chip suggestions, and flat equal buttons.

### How Siri's glow is made

- **Apple publishes nothing about it.** The only description is the newsroom line about "an elegant glowing light that wraps around the edge of the screen". There is no public API for the glow in SwiftUI or UIKit (Read: searches of developer.apple.com found none). Everything below is how other people recreate it.
- **The common recipe is an angular gradient stroke with layered blurs.** [IntelligenceGlow](https://github.com/Livsy90/IntelligenceGlow) (MIT, 144 stars) draws "animated angular gradients, layered blurs" on any shape, honours Reduce Motion, and has a sweep option that moves a highlight round the border. [AppleIntelligenceGlowEffect](https://github.com/jacobamobin/AppleIntelligenceGlowEffect) (MIT, 337 stars) is pure SwiftUI with gradient stops moved on a timer under blur. Its Mac app takes four colours and responds to audio along the bottom edge, which is close to what the owner asked for.
- **The heavier recipe is a Metal shader.** [Aurora](https://github.com/tornikegomareli/Aurora) uses `colorEffect` on iOS 17 and later.
- Nobody found a recreation built on SwiftUI `MeshGradient`.

Inference: the look comes from three things, none of them exotic. Several hues sit side by side, they drift slowly, and they are very soft. That can be drawn with a few moving gradients. It does not need noise or a mesh.

### Libraries, checked before hand-building

| Library | Draws with | Platforms | Latest | Runs off the JS thread | Verdict |
|---|---|---|---|---|---|
| `@shopify/react-native-skia` | Skia | iOS, Android, web | 2.14.0, already installed | Yes. Shared values are props | Use it for all three treatments |
| `react-native-animated-glow` | One SkSL shader on Skia | iOS, Android, web | 3.2.0, Sep 2026, MIT, 434 stars | Yes, per its README | The only maintained match. Draws a glow behind or round a component. Risks: its README records Samsung Adreno shader failures, presets cap at 7 layers, and it documents no input for a shared value. Spike before relying on it |
| `expo-mesh-gradient` | SwiftUI `MeshGradient`, Compose vertices | iOS, Android, tvOS | 58.0.4, Nov 2026 | No. Its props are plain JS values | Skip. Moving it means a JS update per frame, and Android tessellates on the CPU |
| `react-native-edge-glow` | `react-native-svg` | iOS, Android | 0.2.1, 6 stars | Yes | Skip. It is a screen-edge glow, the shape the owner ruled out |
| `@paper-design/shaders-react` | WebGL | Web only (Inference) | 0.0.82 | n/a | Skip |
| `react-native-mesh-gradient` | iOS `MeshGradient` | iOS | 1.0.1, 2024 | No | Skip. Stale |

All Read by a research agent from npm and GitHub on 2026-12-01.

What I would use: Skia's own gradient primitives, with no custom shader. `RadialGradient` fills for the soft fields and a `RoundedRect` stroke with a `SweepGradient` for a rim, their positions and opacity fed by derived values from the loudness shared value and a clock. A [Skia discussion](https://github.com/Shopify/react-native-skia/discussions/2025) holds a working rim-light example of exactly that. Each treatment is small enough that a dependency buys little, and avoiding a hand-written shader also avoids the Adreno failures `react-native-animated-glow` hit.

Android parity: the same code runs. A transparent Skia canvas on Android uses a `TextureView`, which costs a texture copy and about a frame of latency (Skia canvas docs). That is acceptable for slow light. Test on a Samsung phone.

Keeping it cheap (Inference): size the canvas to the bottom band and not the screen, draw at half resolution, use gradients that are already soft in place of a blur pass, stop the clock when nobody speaks, and smooth the 10 Hz loudness with a spring.

### The three treatments

Exported to `/tmp/argo-voice-designs/round2/`. Six phones each, as before. All three share one Composer: suggestion as a ghost chip, the context ring as the button's own border, flat grey 36 pt buttons, and the timer beside the mic.

| | A, Tide | B, Bloom | C, Rim light |
|---|---|---|---|
| File | `ROUND2-A-tide.png` | `ROUND2-B-bloom.png` | `ROUND2-C-rim-light.png` |
| Light | Multi-colour band lying along the bottom edge, under and around the Composer | Three soft lobes rising over the Composer's top edge, with a wash underneath | A thin bright line round the Composer's edge with a travelling hot point, and a faint wash |
| Loudness | Lifts and brightens the band | Sets how high each lobe reaches | Brightens the point and lengthens its tail |
| Person | Warm colours drifting toward the mic | Warm lobes, tallest on the mic's side | Warm point, clockwise from the mic's corner |
| Agent | Cool colours drifting toward the context ring | Cool lobes, tallest on the ring's side | Cool point, the other way, slower |
| Reduced motion | One still colour, state beside the timer | One low still lobe, state beside the timer | Steady rim, no point, state beside the timer |
| Touches the Feed | Barely. The light stays below the last line | Yes. The tallest lobe tints the last lines | No |
| Estimate | 4 to 6 days | 4 to 6 days | 3 to 5 days |

**Timer: beside the mic.** It groups the Conversation's own things on the right, and in the quiet state, with the light off, it is what says the Conversation is still running. That reverses my round 1 advice to hide it behind the plus. With no shape in the bar, something has to mark a live but silent Conversation.

**Recommendation: A, Tide.** It is the closest to what the owner described: Siri's colours, laid flat along the bottom, flowing slowly, brighter as he speaks. It stays off the Feed, which B does not. C is the cheapest and the calmest, and it is the fallback if A runs hot on the phone. A and C also combine: C's rim could be added to A later as a second layer.

## 11. Could not verify

- How ChatGPT's, Meta's, Perplexity's, Grok's and Pi's voice screens look, from a primary source.
- OpenAI's reason for moving voice into the chat.
- Gemini Live's pill, from a Google page. It is known from the recording and from press ([9to5Google](https://9to5google.com/2026/04/07/gemini-live-redesign-android/), Secondary).
- How Apple builds the Siri glow, and what changed in the glow between iOS 26 and iOS 27.
- Any measured frame cost, heat or battery figure for a continuous Skia shader. This needs a Release build on a cabled phone.
- Whether stepping the time uniform caps Skia's redraw rate on ProMotion.
- The cost of Skia's `Blur` and `BlurMask`, and the official `Path.interpolate` page, which returned 404.
- Rive's binary size and whether a worklet can write a Rive value.
- A public way to read the screen's corner radius in React Native.
- Whether Apple says Siri's glow follows the voice, and Apple's own colours and motion for it.
- Whether `react-native-animated-glow` accepts a shared value for its layers.
- Why GitHub lists Skia releases 2.15 and 3.13 while npm's `latest` is 2.14.0.
- Whether GPT-Live reports word timing. That would be needed for reply text that grows with the voice, which is not part of these options.

## Sources

Repo and local: `docs/adr/0064`, `0028`, `0026`, `0020`, `0017`, `0003`; `docs/research/voice-mode.md`; `docs/research/phone-performance.md`; `packages/client/src/features/conversation/components/conversation-band/`; `packages/kit/src/primitives/status/orb/`; branch `argo/mellow-lantern-eea2ce`; `.agents/skills/apple-design/references/hig/` (`motion.md`, `accessibility.md`, `materials.md`, `color.md`, `siri.md`, `live-activities.md`); `/tmp/argo-voice-study/` (`recordings/`, `frames/`, `notes.md`); `/tmp/argo-composer-designs/final/`.

Web, read by the research agents on 2026-12-01:

- OpenAI: [release notes](https://help.openai.com/en/articles/6825453-chatgpt-release-notes), [Voice FAQ](https://help.openai.com/en/articles/8400625-voice-mode-faq)
- Google: [Gemini app redesign](https://blog.google/innovation-and-ai/products/gemini-app/next-evolution-gemini-app/), [I/O 2026 recap](https://blog.google/innovation-and-ai/technology/ai/google-io-2026-all-our-announcements/), [Gemini Live help](https://support.google.com/gemini/answer/15274899), [Expressive research](https://design.google/library/expressive-material-design-google-research), [Gemini visual design](https://design.google/library/gemini-ai-visual-design), [M3 motion theming](https://m3.material.io/blog/m3-expressive-motion-theming)
- Anthropic: [voice mode help](https://support.claude.com/en/articles/11101966-use-voice-mode)
- Apple: [Apple Intelligence, Oct 2024](https://www.apple.com/newsroom/2024/10/apple-intelligence-is-available-today-on-iphone-ipad-and-mac/), [Liquid Glass, Jun 2025](https://www.apple.com/newsroom/2025/06/apple-introduces-a-delightful-and-elegant-new-software-design/), [Siri AI, Jun 2026](https://www.apple.com/newsroom/2026/06/apple-unveils-next-generation-of-apple-intelligence-siri-ai-and-more/), [iOS 18 feature sheet](https://apple.com/ios/ios-18/pdf/iOS_18_All_New_Features_Sept_2024.pdf), [ProMotion and frame rates, WWDC22](https://developer.apple.com/videos/play/wwdc2022-10083/), [Low Power Mode](https://support.apple.com/101604), [`MeshGradient`](https://developer.apple.com/documentation/swiftui/meshgradient)
- W3C: [1.4.1](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html), [1.4.11](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html), [2.2.2](https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html), [2.3.1](https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html), [2.3.3](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html)
- React Native Skia: [canvas](https://wcandillon.github.io/react-native-skia/docs/canvas/overview/), [animations](https://wcandillon.github.io/react-native-skia/docs/animations/animations/), [shaders](https://wcandillon.github.io/react-native-skia/docs/shaders/overview/), [migration to v3](https://wcandillon.github.io/react-native-skia/docs/getting-started/migration/)
- Rive: [React Native runtime](https://rive.app/docs/runtimes/react-native/react-native), [migration guide](https://rive.app/docs/runtimes/react-native/migration-guide), [shared-value PR](https://github.com/rive-app/rive-nitro-react-native/pull/79)
- Lottie: [lottie-react-native](https://github.com/lottie-react-native/lottie-react-native)
- Glow recreations and libraries: [IntelligenceGlow](https://github.com/Livsy90/IntelligenceGlow), [AppleIntelligenceGlowEffect](https://github.com/jacobamobin/AppleIntelligenceGlowEffect), [Aurora](https://github.com/tornikegomareli/Aurora), [react-native-animated-glow](https://github.com/realimposter/react-native-animated-glow), [expo-mesh-gradient](https://docs.expo.dev/versions/latest/sdk/mesh-gradient.md), [react-native-edge-glow](https://github.com/aravi365/react-native-edge-glow), [Skia rim-light discussion](https://github.com/Shopify/react-native-skia/discussions/2025)
- Android: [AGSL](https://developer.android.com/develop/ui/views/graphics/agsl), [Compose graphics modifiers](https://developer.android.com/develop/ui/compose/graphics/draw/modifiers), [`Morph`](https://developer.android.com/reference/kotlin/androidx/graphics/shapes/Morph)
- Reanimated: [performance](https://docs.swmansion.com/react-native-reanimated/docs/guides/performance), [accessibility](https://docs.swmansion.com/react-native-reanimated/docs/guides/accessibility/), [`useReducedMotion`](https://docs.swmansion.com/react-native-reanimated/docs/device/useReducedMotion/)
- React Native: [`AccessibilityInfo`](https://reactnative.dev/docs/accessibilityinfo)
