# Conversation edge glow at a lower GPU cost

Researched 2026-12-09. The question is which way to draw the Conversation edge glow so an iPhone stays cool, without giving up the soft colour bleed Milad likes. A separate change is already lowering the resolution of the glow that ships. This note compares that direction with the other real options. No App code was changed.

Short answer: keep the Metal picture, and draw the soft layers into a texture at about half the screen's pixel count on each axis. Scale that texture up, and leave the 1pt ring at full resolution. That is the trick the CSS glow already uses, and the iOS port never picked it up. `MTKView` or `CAMetalLayer` is the API that actually lets you set that texture size. `MeshGradient`, Liquid Glass, and the public recreations of the Siri ring are different pictures. A full-screen Skia shader repeats the same fragment work and would make Android heavier, because Android already fakes the blur inside gradient stops. If a half-resolution Metal bloom is still too hot on a real phone, copy that Android approximation onto iOS and accept a flatter bloom.

## What was measured

Nothing on a GPU. `simulator.lease` for this Session was called twice. Both times this Mac already had both of its two Simulators in use, and neither call returned a device. No Simulator was booted for this work, and the iPhone was not used.

A Simulator trace would still not be the heat. The Simulator draws with the Mac's GPU. Package power, the thermal state, and whether a half-resolution upsample looks soft enough at arm's length can only be shown on a real iPhone, with the glow up for minutes, not for a single captured frame. Instruments' GPU counters on that phone are the measurement that would make the recommendation numerical. This note stays qualitative on purpose where Apple publishes no number.

## What the glow is

On the phone the light is a full-screen overlay. `VoiceGlow` in `packages/kit/src/primitives/status/voice-glow/voice-glow.ios.tsx` anchors `ArgoVoiceGlow` to the screen when it sits on the bottom edge, and the comment there says the canvas is the whole screen. The native view is `ArgoVoiceGlowView` in `apps/universal-app/modules/argo-voice-glow/ios/ArgoVoiceGlowModule.swift`. It passes a level closure and a light or dark theme. It does not pass a mood.

The level is `max(input, output)` from `ArgoConversationLevels`, read every frame, so the light follows whoever is louder. While a Conversation is open the view stays in `TimelineView`'s animation schedule. That schedule pauses only when the glow is inactive and has faded out (`VoiceGlow.swift`). Silence does not stop it. The engine folds an idle breath under the voice, default strength 0.18 (`VoiceGlowStyle.idle`, `VoiceGlowEngine.step`), so a quiet Conversation still paints.

The picture, from `VoiceGlowLayers` and `VoiceGlowShaders.metal`, is the web stack:

- Seven coloured ellipses, source-over, first lobe on top. The centre lobe follows the low band, its neighbours the mids, the outer pair the highs.
- An inner light, a 1pt edge ring, and a bloom. The bloom is a SwiftUI `blur` of radius `10 * glowSize`, then masked.
- A band: a bell of stacked strokes with a red fringe and a blue fringe, each drawn in a `Canvas` layer that adds its own blur. On a light theme a white wash sits under that line, also blurred.
- The whole stack is clipped to the host's corner radius.

Each of the four lobe layers is `Rectangle().fill(Color.white).colorEffect(shader)`. Apple's `colorEffect` applies the shader "as a filter effect on the color of each pixel", with `position` in user space. There is no parameter for a smaller pixel grid. WWDC 2024 session 10151 says a `layerEffect` shader "will call your shader function for every single pixel of your view." The glow uses `colorEffect`, which is the same per-pixel contract.

The shader loops the lobes for every pixel that is inside the mask. Four of those run, then SwiftUI blurs one of them, then the band blurs again. On a 3x phone the anchored view is the full pixel grid of the screen. That is the cost. The lobe colours themselves are cheap. They are computed once per frame on the CPU, including the hue, brightness, and saturate chain, and uploaded as uniforms. The heat is the pixels, the extra passes, and the fact that the schedule never sleeps during a Conversation.

The library can turn the seven lobes red. `VoiceMoodPalette.standard` maps every negative mood to red: angry is a hot red starting at `(255, 50, 55)` in the dark palette, sad is a deeper crimson starting at `(200, 30, 60)`. The phone view never passes a `VoiceMood`, so that red is not what a muted microphone does on iOS today. The muted red that shipped in #3155 is the desktop and web rim: `ConversationRim` sets the theme's `--color-danger-deep` while the microphone is muted (`conversation-rim.web.tsx`). That commit does not touch `argo-voice-glow`. Any phone replacement still has to be able to recolor the same bleed. It does not have to sample the mood plane unless product wants that blend.

Android is a different drawing of the same lobes. `GlowPainter` says so in its header: where the CSS and the Metal port blur, "the softness is built into the gradients instead." Lobes are `Brush.radialGradient` in a `saveLayer`, masked with `BlendMode.DstIn`. There is no `Modifier.blur` and no AGSL shader in that painter. The App's Android `minSdkVersion` is 28 (`apps/universal-app/app.json`), and a real Compose blur is API 31 and above, so the baked stops are also what older phones can draw.

The CSS original, pinned with the iOS port at Libraries.dev `c9cc4e844badfb90c5998ec246f2919240d80131`, already rasters the soft layers at half size. The comment in `styles.ts` under "Resolution": the box is halved, lengths ride `--vb-z: 0.5`, and the transform scales the layer back up, "the same picture at a quarter of the raster and filter work, which is what a phone at 3x runs out of." The 1px stroke stays full resolution, because at half size "a 3x phone rasters [it] into a faint smear." The iOS port does not set a half-resolution factor anywhere in `VoiceGlowKit`.

## Reduced-resolution Metal

**How it draws.** An `MTKView` is a `UIView` backed by a `CAMetalLayer`. You render into a drawable texture and present it. `drawableSize` is the texture size in pixels. The default is the view's size in native pixels, and with `autoResizeDrawable` left on, the view keeps that in step with its bounds. Set `autoResizeDrawable` to false and set `drawableSize` yourself when you want a different grid. Apple's macOS Metal window guide says a drawable that does not match the display "scales automatically as it presents on the display." The same `drawableSize` setter exists on iOS. `framebufferOnly` defaults to true, which allocates the drawable as a render target only, so Core Animation can optimize it for display. You cannot sample that texture. The soft pass therefore belongs in a private texture at the reduced size. A full-screen triangle samples it into the drawable. The 1pt ring is a separate full-resolution draw, either a thin shader scissored to the edge or a shape layer. `preferredFramesPerSecond` defaults to 60, and the view picks a factor of the screen's maximum. `isPaused` stops the loop.

**GPU cost.** Half the pixels on each axis is a quarter of the fragment invocations and a quarter of the blur bandwidth for the soft stack, which is the author's own claim for the CSS version, not a number measured here. It does not shrink the CPU `step` that builds the lobe uniforms, and it does not shrink a ring that is still full resolution. Dropping the four SwiftUI effect passes matters as much as the pixel count. Each `colorEffect` is its own filtered layer, and the bloom blur is another offscreen of that layer. One command buffer that draws the soft stack once, at the small size, replaces that. Pausing at `preferredFramesPerSecond` 30 while the level is idle is a further cut `MTKView` documents and `TimelineView` does not offer as a knob. No watt or millisecond figure is published for this, and none was captured.

**Look.** This is the same shader, the same seven lobes, the same voice uniforms, the same red palette. The bloom and the inner light are what half resolution is for. The CSS author keeps the hairline full resolution for a reason, and that reason should be kept. The hot core and the band's fringe can soften. That is the visual risk, and it is the thing to look at on a phone, not in a Simulator.

**Android.** Metal does not exist there. Leave `GlowPainter` as it is. A second Android renderer would throw away the cheap path that already ships.

**Effort.** The engine, the lobe table, and the level closure stay. `VoiceGlowLayers` is what changes: the four `colorEffect`s and the SwiftUI blur become one pass. The band should go into that pass or into the same small texture. Leaving the `Canvas` blurs at full resolution keeps a large part of today's cost. The view is already an Expo native view, so an `MTKView` sits in the same module. Colour space wants setting explicitly (`colorspace` on the view). `presentsWithTransaction` exists if the drawable must land in the same transaction as UIKit.

**Risks.** A half-resolution ring smears, as the CSS comment says. Sampling the drawable requires `framebufferOnly = false`, which Apple says costs performance, so don't. A 120 Hz phone may today be painting the SwiftUI schedule as fast as the display offers. Moving to an `MTKView` at its default of 60 changes that cadence. Confirm it on the phone. The Simulator will not show the thermal result either way.

This is the same bet as the in-flight lower-resolution change. The difference is the knob. `colorEffect` has no pixel size. A smaller SwiftUI frame plus `scaleEffect` might reduce the grid, and it might not. Apple describes `position` as user space and does not say that a scale transform drops shader invocations. `drawableSize` is the property that means the texture size.

## React Native Skia

The App already depends on `@shopify/react-native-skia` 2.14.0. Charts and the orb use it. The orb is the useful precedent, and it is not a shader. `orb-renderer.tsx` draws at `min(PixelRatio.get(), 2)` into an image on the UI thread. `orb-canvas.tsx` shows that image with linear sampling. The glow is a different problem: it is screen-sized, and the pixels are the cost.

**How it draws.** A Skia `Canvas` is its own renderer. A custom glow is a `RuntimeEffect` written in SkSL, built with `Skia.RuntimeEffect.Make`, and applied with the `Shader` component. Uniforms are a plain object. The library's maintainer, on issue 455 in 2022, shows a clock fed through `useDerivedValue` into those uniforms, which is how a voice level can move every frame without a React render of the surrounding tree. `Blur` is an image filter: a Gaussian sigma on X and Y, default tile mode `decal`. `Mask` uses the alpha or the luminance of its first child. An offscreen image is possible. Discussion 3433 is someone doing exactly that with `makeShader`, and the uniform packing is awkward enough that the thread exists.

**GPU cost.** A SkSL `main(float2)` that loops seven lobes runs once per pixel of the surface it shades, then `Blur` filters that surface. That is the same shape of work as the Metal shader plus the SwiftUI blur. Skia does not publish a cheaper full-screen path. It gets cheaper only when the surface is small, which is the orb's cap, not a property of Skia. Putting a full-screen canvas over the Feed also rasterises whatever you draw in it. A transparent glow canvas still has a surface.

**Look.** SkSL can reproduce the lobes, the mask, the level, and a muted red uniform. It can look the same. It does not look the same for free: the band's bell and the fringe blurs have to be ported too, or the ceiling of the glow changes.

**Android.** Skia is the one candidate that is the same binary story on both phones. That is its real advantage, and it cuts the wrong way for heat. Android today does not run a fragment shader for this glow. Replacing `GlowPainter` with a Skia runtime shader and a real blur adds the pass the painter was written to avoid. Skia has also shipped platform-specific shader bugs. Issue 1300 was a Metal code-generation bug that made the same SkSL disagree between iOS and Android. It was fixed in 2023. The class of bug is worth remembering if one shader is asked to be the look on both GPUs.

**Web.** Charts already load Skia on web through `WithSkiaWeb`. A Skia glow could run there. The web glow is already the CSS version, including the half-resolution soft layers. Replacing it is not a performance win.

**Effort.** High, for a second implementation of a shader the iOS module already has, plus a decision to either keep or throw out the Compose painter. The orb shows that a small Skia image updated from the UI thread is a pattern the repo knows. A screen-sized shader is not that pattern.

**Risks.** Shader compile hitch on first frame. A second GPU context beside React Native. Premultiplied colour, which the maintainers have had to explain more than once. Android getting hotter. Two lobe implementations drifting unless the Compose painter is deleted.

## MeshGradient, blur, and glass

Read against Apple's docs and WWDC 2024 session 10151 on 2026-12-09. The OS floor is iOS 18 and macOS 15, from ADR 0029. That ADR rejects an iOS 26 minimum.

**MeshGradient.** A 2D grid of positioned colours. Rendering builds Bezier patches and interpolates the vertex colours across each patch. It is available on iOS 18 and macOS 15. In session 10151 Apple calls it a dynamic background or a way to mark that something changed, and says points that are closer together have a sharper transition. SwiftUI implements it with a shader. Pushing points toward the bottom edge still shades patches. It will read as a warped grid, not as seven radial lobes. Animating it from a voice level means feeding new points and colours into the view. Apple does not document a uniform slot or a render-server path that skips `body`. A coarse mesh is very likely cheaper than the lobe shader. It is cheaper because it is a different, coarser picture.

**Blur.** `View.blur(radius:opaque:)` is a uniform Gaussian, on the floor since iOS 13. Apple does not say what resolution it runs at. One coloured ellipse, blurred, can be a soft edge and can be painted the danger red. It is one blob. The glow is seven lobes plus a hairline plus a fringed band. Stacking several blurred shapes gets closer and puts the offscreen blur back, once per shape. There is no public variable-radius blur on `View`. `ScrollEdgeEffectStyle` on iOS 26 is a scroll and toolbar treatment, not a glow, and it is above the OS floor. `Material` frosts whatever is already behind the view. It is not a colour you paint.

**Liquid Glass.** `glassEffect` is iOS 26 and macOS 26. It blurs and refracts the content behind the shape, tints "to suggest prominence," and reacts to touch and pointer. The App already uses `expo-glass-effect`'s `GlassView` for the composer's chrome, and that view falls back to a plain `View` below iOS 26. A tint can lean red. The pixels are still a sample of the Feed behind the glass, and a glow has to be able to fade to nothing, which fights the opacity limits Expo documents for `GlassView`. Apple also says to limit how many glass effects are on screen. The composer is already one.

**Android.** Compose documents `MeshGradientPainter`, the same patch idea, and explicitly contrasts it with linear and radial gradients. `Modifier.blur` is a real blur on API 31 and above, and it draws the composable into a separate graphics layer. Progressive blur needs API 33 and Compose UI 1.13. There is no Liquid Glass. None of these is a reason to redraw the Android glow.

**Effort and risks.** A mesh or a single blurred oval is a small SwiftUI change and the wrong picture. Glass drops every iOS 18 phone, which is the floor the project just chose. Reduce Transparency limits glass and materials. A painted, blurred shape does not have that problem, and it still is not the lobe stack.

## Core Animation, with no per-frame shader

**How it draws.** `CAGradientLayer` fills its shape, including rounded corners. A radial gradient is one ellipse: centre at `startPoint`, width and height from `endPoint`. `colors` and the points are animatable. `CALayer.mask` uses the mask's alpha. Nested masks are unsupported. `shadowRadius` is "the blur radius used to create the shadow," and `shadowColor` is one colour. `shadowPath` lets Core Animation cache that shadow when the shape rarely changes. `shouldRasterize` renders the layer to a bitmap after filters and shadows and before opacity. The engine may reuse that bitmap. It does not promise to. Tech Talk 10857 is blunt about the GPU: a shadow whose shape must be discovered, a mask, some rounded rects, and a visual-effect blur are offscreen passes. The GPU draws the layer somewhere else, then copies it back.

**GPU cost.** A gradient built once and then only faded or moved does not walk seven lobes at every pixel. Opacity sits after the raster cache, so a fade can be cheap if the cache hits. A voice level that changes colours, stops, or endpoints every frame rebuilds the thing the cache was for, and `shouldRasterize` then adds a buffer on top of the draw. `CABasicAnimation` interpolates in the render server, which fits a mute transition. It does not fit a continuous meter unless the app keeps pushing a new `toValue`. A display link that writes opacity and transform is a commit per frame, not a layout of the screen. Apple publishes no crossover where this beats the shader. The win is real when the bitmap is reused. It disappears when the picture inside the bitmap changes every frame.

**Look.** Seven radial layers can sit where the seven lobes sit, and a shape layer can stroke the 1pt ring. Voice level can scale and fade them. Muted red is a new `colors` array, including the seven sad or angry reds, or the single danger red the desktop rim uses. What you lose is the coloured blur. `shadowRadius` blurs a silhouette into one colour. The bloom in the Metal port is a blur of already-coloured lobes. The Android painter is the honest version of this approach: the falloff is in the stops, and the author says the blur is approximated. An iOS port of that painter would match Android and would not match the iOS bloom people are looking at now. Adding a real blur to get the bloom back reintroduces the offscreen pass.

**Android.** Already this design. Keeping the painter and moving iOS to the same stops means two hand-maintained drawings and one look. Moving Android to `Modifier.blur` to chase the Metal bloom is a behaviour change, a no-op below API 31, and it blurs the hairline if the stroke is in the same layer. CSS and the painter both keep that stroke separate.

**Effort.** Smaller than a new shader language. The lobe numbers already exist. The band's bell is not a gradient. It still has to be drawn, or the ceiling of the glow changes. Expect a visual retune against the phone, because a stop ramp and a Gaussian of a coloured bitmap are not the same edge.

**Risks.** A full-screen mask offscreen "can lead to rendering many pixels that the user is never going to see" (Tech Talk 10857). Mask a strip at the bottom edge, not the whole Feed. `shouldRasterize` on a full-screen layer at screen scale is a full-screen bitmap that may not be reused. `allowsGroupOpacity` with several layers under an opacity below 1 "may reduce performance."

## What ships in other apps

Apple has not published how the iOS 18 Siri or Apple Intelligence edge glow is drawn. The WWDC 2024 keynote and Platforms State of the Union describe the features and do not describe a renderer. The Siri Human Interface Guidelines do not either. Treat every diagram of that glow as a guess.

The recreation that was opened, `jacobamobin/AppleIntelligenceGlowEffect`, draws four `RoundedRectangle` strokes of an `AngularGradient`, blurs three of them, and wraps the stack in `drawingGroup`. A timer every half second picks new stops. There is no voice level and no bottom-weighted lobe. It is a rainbow ring. `tornikegomareli/Aurora` is a Metal `colorEffect` whose README says the feel was reverse-engineered from `IntelligentLightFrag` in the private `SiriUICore` framework, and that no Apple binary is included. Private frameworks are not an API. A full-perimeter Metal ring is also the cost model we already have.

ChatGPT's voice orb was described by a designer on that team, Gavin Nelson, on 8 July 2026: the material was sketched in Blender and translated to Metal and WebGL. That is a shader, and it is an orb, not a screen-edge technique. Gemini's voice UI has no public rendering description that turned up in the sources opened.

The family this glow already belongs to is the one to copy from. CSS gradients, masks, and `filter: blur`, with soft layers at half resolution and the hairline at full resolution. Android's stop-based copy of that, when a real blur is too expensive. The iOS port took the shader and left the half-resolution behind.

## Comparison

| Approach | What the GPU does | Match to the bleed, the level, and a red state | Android | Effort |
| --- | --- | --- | --- | --- |
| Today's iOS glow | Four full-screen `colorEffect`s, a full-screen blur, more blurs on the band. Every frame of a Conversation, including silence. | The look, by definition. Red palettes exist and are not wired to mute. | Separate painter, softness in the stops. | Already shipped. |
| Half-resolution Metal drawable | One soft pass at about a quarter of the pixels, scaled up. Ring at full resolution. Can idle at 30 or 60 fps. | Same shader and same colours. Hairline stays sharp if it is not in the small texture. Core and band may soften. | Unchanged. | The in-flight resolution work, done with `drawableSize`, including the band. |
| Skia runtime shader and blur | Same per-pixel lobe walk and a Gaussian, on a Skia surface. Cheap only if that surface is small. | Can match, after a port of the band. | Replaces a cheap painter with a shader. Can get hotter. minSdk 28 cannot assume API 31 blur either. | High, and a second implementation. |
| `MeshGradient` | Coarse patches. Likely cheap. | A warped grid. Level and red are just new vertices. | Compose has the same primitive. Still not the lobes. | Small, and the wrong picture. |
| One blurred shape | A Gaussian of one oval. Apple does not say at what resolution. | One blob, in any colour, including danger red. | `Modifier.blur` on API 31, ignored below. | Small, and a different glow. |
| Liquid Glass | Backdrop sample, refraction, touch. | A tint on the Feed. Not a bleed you paint. iOS 26 only. | No equivalent. `GlassView` is already a plain view there. | Do not. |
| Core Animation gradients | One ellipse per lobe, composited. Cheap when the bitmap is reused. A real blur puts the offscreen pass back. | Lobes and a red recolor, yes. Coloured bloom, no, unless you blur again. This is the Android look. | Already shipped, in this form. | Medium, plus a visual retune. |

## Recommendation

Do the lower-resolution work as an explicit Metal texture, not as a hope that `scaleEffect` shrinks a `colorEffect`. Half size on each axis for the inner light, the bloom, and the band. Full resolution for the 1pt ring. Keep the lobe shader and the level closure. Pause or drop to 30 fps when the level is idle and the breath can tolerate it. Leave Android on `GlowPainter`.

Do not switch the glow to `MeshGradient`, to glass, to a Siri-style angular stroke, or to a screen-sized Skia shader. Skia is already the right tool for the orb, which is small and capped at 2x. It is the wrong trade for a full-screen bleed, and it would spend Android's headroom.

If a phone profile of that half-resolution pass is still in a serious thermal state, the next design is the one Android already runs: radial gradients with the falloff in the stops, no full-screen blur, hairline kept separate. Tell whoever is looking at it that the bloom will be flatter. That is a product choice, and it should be made with a phone in hand, not from this note.

Wire the muted red as a colour uniform or a `colors` update on whatever draws the lobes. The desktop rim already uses `--color-danger-deep` for a muted microphone. The phone library can blend seven reds through `VoiceMood`, and the shipping view passes neither. Pick one of those, in the same change that moves the pixels, so the red state does not grow a third renderer.

## Sources

Read 2026-12-09 unless noted.

- `apps/universal-app/modules/argo-voice-glow/ios/VoiceGlowKit/`, especially `VoiceGlow.swift`, `VoiceGlowLayers.swift`, `VoiceGlowShaders.metal`, `VoiceGlowEngine.swift`, `VoiceGlowStyle.swift`, `VoiceMoodPalette.swift`, and `ArgoVoiceGlowModule.swift`.
- `packages/kit/src/primitives/status/voice-glow/voice-glow.ios.tsx` and `voice-glow-props.ts`.
- `packages/kit/src/primitives/status/orb/orb-renderer.tsx` and `orb-canvas.tsx`.
- `packages/client/src/lib/product/conversation-rim.web.tsx`.
- Android painter: `apps/universal-app/modules/argo-voice-glow/android/vendor/voice-glow-compose/.../Painter.kt`. `minSdkVersion` 28 in `apps/universal-app/app.json`. `@shopify/react-native-skia` 2.14.0 in `pnpm-workspace.yaml`.
- CSS original, resolution comment: [styles.ts at c9cc4e84](https://github.com/Jakubantalik/Libraries.dev/blob/c9cc4e844badfb90c5998ec246f2919240d80131/packages/voice-glow/src/styles.ts).
- [colorEffect(_:isEnabled:)](https://developer.apple.com/documentation/swiftui/view/coloreffect(_:isenabled:)).
- [MTKView](https://developer.apple.com/documentation/metalkit/mtkview), [drawableSize](https://developer.apple.com/documentation/metalkit/mtkview/drawablesize), [preferredFramesPerSecond](https://developer.apple.com/documentation/metalkit/mtkview/preferredframespersecond), [framebufferOnly](https://developer.apple.com/documentation/metalkit/mtkview/framebufferonly).
- [CAMetalLayer.drawableSize](https://developer.apple.com/documentation/quartzcore/cametallayer/drawablesize).
- [Managing your game window for Metal in macOS](https://developer.apple.com/documentation/metal/managing-your-game-window-for-metal-in-macos), on a drawable that does not match the display.
- WWDC 2024 session 10151, "Create custom visual effects with SwiftUI." Transcript read 2026-12-09.
- [MeshGradient](https://developer.apple.com/documentation/swiftui/meshgradient), [blur(radius:opaque:)](https://developer.apple.com/documentation/swiftui/view/blur(radius:opaque:)), [glassEffect(_:in:)](https://developer.apple.com/documentation/swiftui/view/glasseffect(_:in:)), [Applying Liquid Glass to custom views](https://developer.apple.com/documentation/swiftui/applying-liquid-glass-to-custom-views).
- [CAGradientLayer](https://developer.apple.com/documentation/quartzcore/cagradientlayer) and the iPhoneOS SDK header. [shouldRasterize](https://developer.apple.com/documentation/quartzcore/calayer/shouldrasterize). [Tech Talk 10857](https://developer.apple.com/videos/play/tech-talks/10857/).
- [Skia Blur](https://shopify.github.io/react-native-skia/docs/image-filters/blur). Runtime shader uniforms: [Shopify/react-native-skia issue 455](https://github.com/Shopify/react-native-skia/issues/455). Cross-platform shader mismatch: [issue 1300](https://github.com/Shopify/react-native-skia/issues/1300).
- [Compose blur](https://developer.android.com/develop/ui/compose/graphics/blur/overview). [RenderEffect.createBlurEffect](https://developer.android.com/reference/android/graphics/RenderEffect), API 31. [Compose mesh gradients](https://developer.android.com/develop/ui/compose/graphics/draw/mesh-gradient).
- [AppleIntelligenceGlowEffect IOS.swift](https://github.com/jacobamobin/AppleIntelligenceGlowEffect/blob/main/IOS.swift). [Aurora README](https://github.com/tornikegomareli/Aurora/blob/main/README.md).
- ADR 0029, iOS 18 and macOS 15.
