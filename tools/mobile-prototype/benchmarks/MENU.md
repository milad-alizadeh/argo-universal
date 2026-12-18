# Arena guest navigation through app controls

Arena Mobile 9c9ad6c309e8f1de3b715aac35f9fa909c5b23e3, 17 December 2026, Apple M5 Pro, 18 cores, 48 GiB, macOS 27.2.1. Run in tools/mobile-prototype after the local [host setup](../arena/README.md). Use this for the agent benchmark instead of the earlier direct push.

```sh
ARENA_LOCALE_TEST=1 python3 benchmarks/roundtrip.py 5
python3 benchmarks/menu-capture.py
```

[Home](../.local/matched/guest-menu-c62wpq9n/Home.png) · [Profile](../.local/matched/guest-menu-c62wpq9n/Home-menu.png) · [Language & Region](../.local/matched/guest-menu-c62wpq9n/Language-row.png) · [Profile again](../.local/matched/guest-menu-c62wpq9n/Back-to-Profile.png) · [Home again](../.local/matched/guest-menu-c62wpq9n/Back-to-Home.png) · [Source and events](../.local/matched/guest-menu-c62wpq9n/trace.json)

## Acceptance and execution

The standard guest config hid the Language row. This run supplies Arena's automation flagOverrides through Settings.get. For both reference platforms use base64 of {"tolgee-localization":true} as flagOverrides in an isolated automation build, en-US guest, empty Home rails, matching locale list, no sign-in or external calls. A standard build without this automation switch needs equivalent local feature configuration. Do not substitute a direct route or mutate the device locale.

The actual index.js and FlagOverridesService run. Home's ScreenHeader, HomeHeader, MenuButton and BadgeButton open Profile. Its useProfileData evaluates menuItems and menuSections. ProfileRow fires the app's analytics event into a local log and the native route case calls navigation.navigate. DefaultHeader on Language & Region and Profile supplies each Back callback. The [driver](menu.py) verifies routing events separately from the host's test-ID-based screen labels. It rejects the direct NavigationRef.push hook. It checks three distinct controller identities in order A B C B A, appearance, disappearance, dismissal, JS callbacks, progress and draws. The untimed capture run also requires both return PNGs to be byte-identical.

## Agent and replay

[Live dedicated agent trace](../.local/matched/locale-nav-n687kcax/trace.jsonl) before layout corrections. One successful task without retries. Launch 789.123 ms, inspect 0.084 ms. Acknowledgement / observed state in ms for Menu 0.247 / 358.117, Language row 0.283 / 331.284, first Back 0.281 / 335.592, second Back 0.254 / 329.877. Total 23.306 seconds through logs, including five screenshots and agent/tool gaps. Inference time unavailable separately. [Original Profile](../.local/matched/locale-nav-n687kcax/profile.png) exposed missing margins, chevron alignment, untranslated keys and truncated multi-part text.

[Replay samples](../.local/matched/roundtrip-p04a78hs/samples.jsonl) after corrections. Five of five passed. Same monotonic client clock and [ack definition](INPUT.md). Fresh processes on a prebuilt host with uncontrolled cache warmth. No OS boot, model, screenshots or build time. Warm foreground after one background cycle. Inspect reads the cached semantic tree over the persistent pipe. Each action ends when the response contains the expected state after transition. Four reads per observation. Nearest-rank p95 equals the maximum for five samples. First Home inspections precede Menu and second Home inspections follow the return.

| Step | n | Ack median ms | Ack p95 ms | State median ms | State p95 ms | Median response bytes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| launch | 5 | — | — | 816.303 | 959.3 | 634 |
| background | 5 | 3.416 | 5.402 | 5.045 | 7.159 | 85 |
| foreground | 5 | 0.943 | 5.257 | 4.899 | 9.338 | 681 |
| inspect Home | 20 | — | — | 0.046 | 0.083 | 629.0 |
| Home menu | 5 | 0.139 | 0.165 | 352.748 | 356.638 | 357 |
| inspect ProfileScreen | 40 | — | — | 0.045 | 0.116 | 321.0 |
| Language row | 5 | 0.104 | 0.111 | 338.062 | 338.924 | 259 |
| inspect LanguageRegionScreen | 20 | — | — | 0.047 | 0.154 | 223.0 |
| Back to Profile | 5 | 0.089 | 0.208 | 334.446 | 336.015 | 358 |
| Back to Home | 5 | 0.101 | 0.13 | 330.163 | 331.071 | 667 |
| inspect HomeScreen | 20 | — | — | 0.049 | 0.134 | 630.0 |
| open Search | 5 | 0.159 | 0.489 | 132.624 | 132.937 | 305 |
| type rookie | 5 | 7.85 | 8.602 | 15.074 | 16.965 | 393 |
| clear | 5 | 4.187 | 5.858 | 8.124 | 9.901 | 303 |
| dismiss | 5 | 0.822 | 1.161 | 4.018 | 4.459 | 665 |

Across 20 transitions the median was 41.0 draw callbacks. Median elapsed time at the last draw was 324.6 ms. The host schedules a 320 ms slide. These callbacks can include extra redraws and do not establish presentation FPS. [Raw transition example](../.local/matched/roundtrip-p04a78hs/transition-1.json).

## Compatibility boundary

[Unchanged native screen sources and host layer](../arena/standard/README.md) handle the navigation stack. The [profile bindings](../arena/profile.mjs) provide a static in-memory SectionList adapter without scrolling or virtualization, fixed empty counts and guest services, a version label from the checkout marketing version without build or OTA suffix, no-op sign-out dependencies and offline analytics. Other Profile destinations and locale selection are excluded from semantic actions. [Route bindings](../arena/route.mjs) still provide two locale fixtures. The Home feed is empty. The translation adapter resolves legacy unprefixed keys against Arena's bundled English dictionary. The host joins raw text children and handles a final empty width-only spacer as trailing margin. Yoga computes geometry. AppKit draws the result and Rust targets the measured controls. No mobile OS, full Fabric mounting, mobile accessibility, Liquid Glass or visual parity is established. [Stock blockers](STOCK.md) still apply.
