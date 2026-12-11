# Hosted video playback

Research date 2026-12-01, for [#2794](https://github.com/milad-alizadeh/argo-universal/issues/2794). It follows `docs/research/feed-video.md` on `argo/swift-forest-6a6b63`, which chose the web view. Argo source checked at `389ceb1c2`, and the hosted player at `d9851ca43` on that branch.

The question was whether an app can play a YouTube, Vimeo or Loom link better than in a web view.

Quotes come from the pages named, read on 2026-12-01 through a fetch tool that caps and sometimes trims quotes, so check the wording at the link before repeating it outside this repo. A claim marked **unconfirmed** has no primary source. Nothing here was measured on a device. The Mac was busy, so no build or simulator ran.

## Verdict

There is no better way for these three providers, and the reason is the providers' terms.

- **YouTube has no native player for third-party apps.** Google removed the Android one and archived the iOS one, which was a web view all along. Its rules name the OS web view as the way to embed the player. The only native route is pulling the stream out of YouTube, which the Developer Policies forbid.
- **Vimeo and Loom give a stream URL only to the video's owner.** Vimeo does it through its API on a paid plan. Loom has no such API at all. A link that an Agent or a person pastes belongs to someone else, so the embed is the only supported player.
- **A native player is right wherever the Device holds a real media URL.** That covers local files and direct `.mp4`, `.mov`, `.webm` and `.m3u8` links, and Argo already plays those with `expo-video`.

So the plan stands. A poster in the Feed, the provider's embed in a full-screen web view, and local files in the native player. Bluesky, which is also React Native and Expo, ships the same shape. Telegram plays YouTube in a web view on both platforms.

The web view does have gaps. Six small changes close the ones that can be closed, listed under [Recommendation](#recommendation). One of them is a terms problem in the code as built.

## What Argo does today

On `argo/swift-forest-6a6b63` at `d9851ca43`:

- `feed-media-links.ts` turns a link into an embed address. YouTube becomes `https://www.youtube-nocookie.com/embed/<id>?playsinline=1&autoplay=1`. Vimeo becomes `https://player.vimeo.com/video/<id>?autoplay=1&dnt=1`, with `h=<hash>` for an unlisted video. Loom becomes `https://www.loom.com/embed/<id>?autoplay=1`.
- `hosted-player.native.tsx` loads a one-iframe HTML page in `react-native-webview` with `baseUrl: 'https://dev.argo.app'`. The iframe carries `referrerpolicy="strict-origin-when-cross-origin"`. The web view sets `allowsInlineMediaPlayback`, `allowsFullscreenVideo`, `allowsPictureInPictureMediaPlayback` and `mediaPlaybackRequiresUserAction={false}`.
- `open-video.native.tsx` draws the player in a full-screen `Modal`, 16:9 and centred, with a close button at the top right of the screen. The hosted player is a lazy import, the ADR-0017 exception.
- A local file or a direct media URL goes to `expo-video` in the same `Modal`.

`dev.argo.app` is the App's bundle identifier and Android package (`apps/universal-app/app.json`), which is what YouTube asks the Referer to be. See the next section.

## YouTube

### Official players

| Option | What it is | Status |
| --- | --- | --- |
| YouTube Android Player API | The only native player Google ever offered | "The Android Player API was deprecated in 2023 and is no longer available." Revision history entry of 2025-01-23 ([terms revision history](https://developers.google.com/youtube/terms/revision-history)). Its docs page now returns 404 |
| `youtube-ios-player-helper` | A `WKWebView` around the IFrame API. Its description reads "add inline playback of YouTube videos through a WebView" | Archived by Google on 2024-12-05. Last release 1.0.4 on 2021-12-10 ([repo](https://github.com/youtube/youtube-ios-player-helper)) |
| IFrame Player API | The web player, in a browser or an OS web view | Current. The route Google documents for apps ([reference](https://developers.google.com/youtube/iframe_api_reference)) |

I found no other Google SDK that draws YouTube video natively in someone else's app. That is an absence in the docs I read, and Google does not state it outright.

Google's rules treat the web view as the normal case. From [Required Minimum Functionality](https://developers.google.com/youtube/terms/required-minimum-functionality), in the identity rules added on 2025-07-07:

- "When integrating the YouTube embedded player in a WebView, use one of the OS-provided WebView types when available." It lists `WKWebView` and `SFSafariViewController` on Apple platforms, and `WebView` and Custom Tabs on Android.
- "In WebView integrations such as a mobile app or desktop app, `HTTP Referer` is empty by default." A page loaded from HTML sets it with `baseUrl`. The value is an `https://` address whose domain is the app's identifier, such as the bundle ID, and it stays the same across versions.
- "Failure to comply with these requirements might result in reduced functionality." The IFrame API's error 153, added 2025-07-09, means "the request does not include the `HTTP Referer` header or equivalent API Client identification" ([IFrame revision history](https://developers.google.com/youtube/iframe_api_revision_history)).
- On Android, since 2024-06-24, "embedding apps automatically send an attested app ID to YouTube" through the WebView Media Integrity API (same revision history).

Argo's `baseUrl` of `https://dev.argo.app` and its referrer policy already match these rules.

### What the terms forbid

From the [Developer Policies](https://developers.google.com/youtube/terms/developer-policies) (no date on the page, and the revision history's newest entry is 2026-06-01). An API Client must not:

| Clause | Text |
| --- | --- |
| III.I.7 | "separate, isolate, or modify the audio or video components of any YouTube audiovisual content" |
| III.E.1.a | "download, import, backup, cache, or store copies of YouTube audiovisual content without YouTube's prior written approval" |
| III.I.6 | "modify, build upon, or block any portion or functionality of a YouTube player" |
| III.I.9 | "create, include, or promote features that play content, including audio or video components, from a background player" |
| III.I.5 | "modify, interfere with, replace, or block advertisements placed or served by YouTube" |
| III.I.4 | "remove, obscure, alter, or disable any links that appear in YouTube players" |

From Required Minimum Functionality:

- "Embedded players must have a viewport that is at least 200px by 200px."
- "You must not display overlays, frames, or other visual elements in front of any part of a YouTube embedded player", and that includes its controls.
- Autoplay "must not initiate an automatic playback until the player is visible and more than half of the player is visible", and one screen may autoplay one player.
- A thumbnail that starts playback is "at least 120 pixels wide and 70 pixels tall".

The consumer [Terms of Service](https://www.youtube.com/t/terms), effective 2025-03-17, forbid downloading content except as the Service permits, using "automated means (such as robots, botnets or scrapers)", and attempts to "circumvent, disable, fraudulently engage, or otherwise interfere with the Service".

Stream extractors break these rules. Tools such as yt-dlp, the NewPipe extractor and `react-native-ytdl` fetch YouTube's media URLs and hand them to AVPlayer or ExoPlayer. That separates the video from the player, bypasses the ads and uses the site by automated means. No page names those tools, so this is my reading of III.I.5, III.I.6 and III.I.7. Extractors also break whenever YouTube changes its player code. Telegram for Android still carries one, `YoutubeVideoTask` in [`WebPlayerView.java`](https://github.com/DrKLO/Telegram/blob/master/TMessagesProj/src/main/java/org/telegram/ui/Components/WebPlayerView.java), and the code now appears to skip it (**unconfirmed**, read but not run).

### React Native libraries

| Library | What it wraps | Latest release | Avoids a web view |
| --- | --- | --- | --- |
| [`react-native-youtube-iframe`](https://github.com/LonelyCpp/react-native-youtube-iframe) | "A simple wrapper around the youtube iframe js API", on `react-native-webview` | 2.4.1, 2025-07-01 | No |
| [`react-native-youtube-bridge`](https://github.com/react-native-bridges/react-native-youtube-bridge) | "YouTube's iframe player instead of native YouTube modules", on `react-native-webview` | 2.2.4, 2026-10-17 | No |
| [`react-native-youtube`](https://github.com/davidohayon669/react-native-youtube) | "YoutubePlayer-in-WKWebView for iOS and YouTube Android Player API for Android" | 2.0.2, 2021-06-21 | Dead. Its Android half is the removed API |
| [`expo-video`](https://docs.expo.dev/versions/latest/sdk/video/) | AVPlayer and Media3, for media URLs. Its docs never mention YouTube | 58.0.14, 2026-11-11 | Native, but it cannot open a YouTube link |

Outside React Native the picture is the same. [`android-youtube-player`](https://github.com/PierfrancescoSoffritti/android-youtube-player), 13.1.0 on 2026-11-01, "is a wrapper around the IFrame Player API, which runs inside of a WebView". [YouTubePlayerKit](https://github.com/SvenTiigi/YouTubePlayerKit) for Swift does the same in a `WKWebView`.

The two maintained React Native libraries add JavaScript control of the player, such as play, seek and state events. Argo needs none of that, because the reader opens the player and uses YouTube's own controls. Argo's 20 lines of HTML do the same job without a dependency.

## Vimeo

- **No current native player SDK.** Vimeo archived [`PlayerKit`](https://github.com/vimeo/PlayerKit) for iOS on 2021-08-26 with the note "This library has been deprecated and will be removed in the future." Its [Player SDK](https://github.com/vimeo/player.js) "allows you to interact with and control an embedded Vimeo Player", which is the iframe.
- **File and HLS links exist, for the owner.** The API returns `play`, `files` and `download` links to a token "that has the public, private, and video_files scopes" ([Vimeo Help](https://help.vimeo.com/hc/en-us/articles/12427806914577-Get-video-file-and-download-links-from-the-API)). "We recommend using the play field for third-party players", and those links expire after 24 hours. "Direct links are available on Professional, Studio, or Enterprise plans" ([Vimeo Help](https://help.vimeo.com/hc/en-us/articles/12426150952593-Direct-links-to-video-files)). Both pages speak of your own library. Neither says in one sentence that another account's public video is out of reach, but the token and plan rules leave no way to ask for one.
- **`expo-video` would play such a link.** It plays HLS on iOS and Android, given a `.m3u8` address or `contentType: 'hls'` ([expo-video](https://docs.expo.dev/versions/latest/sdk/video/)). Not tested. It would help only a person who pastes their own Vimeo videos and gives Argo a token from a paid plan.
- **The scraper route is off limits.** Downloaders read the player's undocumented `config` JSON. Vimeo says internal APIs "are not intended for third-party use and may be modified or changed at any time without notice" ([API best practices](https://help.vimeo.com/hc/en-us/articles/12427851678097-API-Best-Practices)). The [Terms of Service](https://vimeo.com/terms), last updated 2024-07-08, forbid access by "any automated means (such as robots, botnets, or scrapers)" outside the API, and attempts to "circumvent any of our security, rate-limiting, filtering, digital rights management measures". The [API License Addendum](https://vimeo.com/legal/service-terms/api), last updated 2026-03-09, adds "You may not modify, obscure, or interfere with any element of our embeddable video player".
- **oEmbed gives the poster without a token.** `https://vimeo.com/api/oembed.json?url=<link>` returned `title`, `thumbnail_url`, `duration`, `width`, `height` and the iframe `html`, with no sign-in (live response, 2026-12-01). Private and domain-restricted videos are **unconfirmed**.
- **Embed parameters** ([Vimeo Help](https://help.vimeo.com/hc/en-us/articles/12426260232977-About-Player-parameters)). `playsinline` is on by default. `pip` shows "the picture-in-picture button in the control bar" and is off by default. `dnt` "blocks the player from collecting session data and analytics", and Argo sets it. `texttrack` picks a caption track. "AirPlay is only supported on Safari."

`developer.vimeo.com` needs JavaScript to draw and could not be read, so the Vimeo facts come from Vimeo's Help Centre, its legal pages and live responses.

## Loom

- **Embed only.** Loom documents an embed iframe and an [Embed SDK](https://dev.loom.com/docs/embed-sdk/api) whose `oembed()` "Fetches oembed metadata of provided Loom URL". I found no public API that returns a video file or an HLS address. An Atlassian REST API for Loom in 2026 is **unconfirmed**, because its developer page sits behind a sign-in.
- **oEmbed gives the poster without a token.** `https://www.loom.com/v1/oembed?url=<share link>` returned `title`, `thumbnail_url`, `duration`, `width`, `height` and the iframe `html`, with no sign-in (live response, 2026-12-01).
- **The share page holds no file address.** A public share page declares `og:video:type` as `video/mp4`, but its only player tag is `twitter:player`, pointing at `https://www.loom.com/embed/<id>` (live page, 2026-12-01).
- **Download belongs to the owner.** "Admins/creators on a Starter Free plan cannot download videos", and a viewer downloads only when a paid owner allows it and the viewer is signed in ([Atlassian Support](https://support.atlassian.com/loom/docs/download-your-loom-video/)).
- **Terms.** `loom.com/terms` redirects to the [Atlassian Customer Agreement](https://www.atlassian.com/legal/atlassian-customer-agreement), effective 2026-10-01, which bars seeking "to access the source code or non-public APIs to the Products". The [Acceptable Use Policy](https://www.atlassian.com/legal/acceptable-use-policy), effective 2026-11-24, bars "Accessing or searching any part of our services by any means other than our publicly supported interfaces (for example, "scraping")". The `transcoded-url` and CDN addresses that downloaders use are non-public interfaces.
- **Private Looms need a sign-in.** A workspace-only Loom shows a message in the embed where the video would be, since Loom cannot tell who is watching (Atlassian Support, read through search snippets, so treat as **unconfirmed**). The web view holds no Loom session, so these will not play in Argo.

## Generic native routes

- **oEmbed returns a player, not a stream.** For the `video` type the spec's `html` field is "The HTML required to embed a video player" ([oembed.com](https://oembed.com/)). It is useful for the poster, title and duration.
- **OpenGraph points at the embed page.** YouTube and Vimeo both publish `og:video:url` as their embed address with `og:video:type` of `text/html` (live pages, 2026-12-01). No file address is there to play.
- **A stream URL comes from the content's owner.** Mux serves `https://stream.mux.com/{PLAYBACK_ID}.m3u8` for AVPlayer and ExoPlayer ([Mux](https://www.mux.com/docs/guides/play-your-videos)). Cloudflare Stream gives "its own unique HLS and DASH manifest" for each video ([Cloudflare](https://developers.cloudflare.com/stream/viewing-videos/using-own-player/)). Vimeo does it for the owner on a paid plan. An app plays these natively because the owner hands over the address, which is the opposite of a pasted YouTube link.
- **Argo already takes this route where it can.** A direct `.mp4`, `.mov`, `.webm` or `.m3u8` link plays in `expo-video`.

## What other apps do

Source code is the only firm evidence here. The closed apps do not document how they play video.

| App | What it does | Evidence |
| --- | --- | --- |
| Bluesky, React Native and Expo | Poster, then `react-native-webview` on press. YouTube loads a Bluesky-hosted page at `https://bsky.app/iframe/youtube.html?videoId=…`, and Vimeo loads `https://player.vimeo.com/video/<id>?autoplay=1`. It sets `mediaPlaybackRequiresUserAction={false}`, `allowsInlineMediaPlayback`, `allowsFullscreenVideo` and `setSupportMultipleWindows={false}`, and keeps the screen awake | [`ExternalPlayer.tsx`](https://github.com/bluesky-social/social-app/blob/main/src/components/Post/Embed/ExternalEmbed/ExternalPlayer.tsx), last changed 2026-10-20, and [`embed-player.ts`](https://github.com/bluesky-social/social-app/blob/main/src/lib/strings/embed-player.ts) |
| Telegram iOS | The IFrame API in a `WKWebView`, loaded with `loadHTMLString(html, baseURL: "https://ph.telegra.Telegraph")`. Picture in picture is off for embeds | [`YoutubeEmbedImplementation.swift`](https://github.com/TelegramMessenger/Telegram-iOS/blob/master/submodules/TelegramUniversalVideoContent/Sources/YoutubeEmbedImplementation.swift), last changed 2026-10-13 |
| Telegram Android | The IFrame API in a `WebView`, through `loadDataWithBaseURL("https://messenger.telegram.org/", …)` | [`EmbedBottomSheet.java`](https://github.com/DrKLO/Telegram/blob/master/TMessagesProj/src/main/java/org/telegram/ui/Components/EmbedBottomSheet.java) |
| Mattermost, React Native | No player. A poster whose press calls `Linking.openURL`, so the YouTube app or the browser opens | [`youtube/index.tsx`](https://github.com/mattermost/mattermost-mobile/blob/main/app/components/post_list/post/body/content/youtube/index.tsx) |
| Zulip, Flutter | Opens the link outside the message list | [`content.dart`](https://github.com/zulip/zulip-flutter/blob/main/lib/widgets/content.dart) |
| Notion | Embeds YouTube and Loom. "Embeds that require login to an external site will not work on Notion's desktop app or mobile apps." How it draws them is **unconfirmed** | [Notion Help](https://www.notion.com/help/embed-and-connect-other-apps) |
| Slack, Discord, Linear, X, Reddit | **Unconfirmed.** Their help pages do not say, and X's player card docs would not load. Discord users report that a YouTube link on a phone opens the YouTube app, which is a secondary source | [Slack Help](https://slack.com/help/articles/204399343-Share-links-and-set-preview-preferences) covers previews only |

Every app whose code I could read does one of two things. It plays the provider's iframe in a web view, or it hands the link to the OS. None plays YouTube in a native player.

## Web view versus native player

No primary source gives a memory figure or a time to first frame for either one. Apple, WebKit and Google publish none. The table says what the docs do state. Real numbers need a run on a phone.

| | Provider embed in a web view | Native player, `expo-video` |
| --- | --- | --- |
| Startup | Starts a web content process, loads the page, then the provider's script, then the video. Slower by design. No figure published | One player object and the media request |
| Memory | A separate process on iOS, "Web views use a separate process to render and manage web content" ([Apple](https://developer.apple.com/documentation/webkit/wknavigationdelegate/webviewwebcontentprocessdidterminate(_:))). On Android 8 and later too, where its native memory "can silently grow to gigabytes" ([Android](https://developer.android.com/develop/ui/views/layout/webapps/manage-webview-memory)). The OS can end the process, and the view stays blank until the app reloads it | In the App's process, and released on unmount |
| Full screen | Works. iOS needs `allowsInlineMediaPlayback` to stay inline, and Android needs `allowsFullscreenVideo` ([react-native-webview](https://github.com/react-native-webview/react-native-webview/blob/master/docs/Reference.md)). Without the Android prop the page is told full screen is unsupported ([`onShowCustomView`](https://developer.android.com/reference/android/webkit/WebChromeClient)) | System player, `enterFullscreen()` |
| Picture in picture | iOS has `allowsPictureInPictureMediaPlayback`. Whether YouTube's embed offers it is **unconfirmed**. Android WebView has no documented picture in picture for page video | `allowsPictureInPicture`, with the config plugin's `supportsPictureInPicture` |
| AirPlay and Cast | `allowsAirPlayForMediaPlayback` on iOS. No Cast in Android WebView, per a Google issue tracker thread (secondary) | `VideoAirPlayButton`, and `allowsExternalPlayback` defaults to true |
| Captions | The provider's own menu. YouTube's `cc_load_policy=1` turns them on by default, and Vimeo has `texttrack` | `subtitleTrack` and `availableSubtitleTracks` |
| Ads | YouTube's embed shows its ads and the app may not block them. A YouTube Premium member gets no benefit, since the web view is not signed in | None |
| Autoplay | Muted video may autoplay, and sound needs a gesture ([WebKit, 2016-07-25](https://webkit.org/blog/6784/new-video-policies-for-ios/)). On Android "the default is `true`" for requiring a gesture ([`WebSettings`](https://developer.android.com/reference/android/webkit/WebSettings#setMediaPlaybackRequiresUserGesture(boolean))). Argo turns the requirement off because the reader has already pressed play | The App decides |
| Background audio | Forbidden for YouTube by III.I.9 | `staysActiveInBackground`, with a config plugin option |

Two speed-up ideas do not apply. Sharing a `WKProcessPool` has had no effect since iOS 15 ("Creating and using multiple instances of WKProcessPool no longer has any effect", [Apple](https://developer.apple.com/documentation/webkit/wkwebviewconfiguration/processpool)). Creating a hidden web view ahead of time has no Apple or Google guidance behind it (**unconfirmed**), and it would break the rule that the Feed holds no player.

The native player is better on every row. It cannot be used for these providers because none of them will give the Device a stream.

## Recommendation

Keep the plan. Poster in the Feed, the provider's embed in a full-screen web view on press, and `expo-video` for local files and direct media links. It is built on `argo/swift-forest-6a6b63` and costs one new development build for `react-native-webview`.

| Provider | Play it with | Why |
| --- | --- | --- |
| YouTube | IFrame embed in the web view, as built | The only route Google allows. Referer and privacy mode are already right |
| Vimeo | Embed in the web view, as built | File links exist only for the owner's token on a paid plan |
| Loom | Embed in the web view, as built | No stream API exists |
| Direct `.mp4`, `.mov`, `.webm`, `.m3u8` | `expo-video`, as built | The link is the stream |
| Local files | `expo-video`, as built | The Server serves the Blob |

Changes worth making to the web view player. The estimates are mine and assume the branch as it stands.

| # | Change | Why | Cost |
| --- | --- | --- | --- |
| 1 | Keep the close button off the player when the phone is in landscape | The App allows landscape (`"orientation": "default"`), and a 16:9 player then fills the screen under the button at the top right. YouTube forbids "overlays, frames, or other visual elements in front of any part" of its player. Read from the layout code, not seen on a device | About an hour, plus a design decision on where the button goes |
| 2 | Reload on `onContentProcessDidTerminate`, and on Android's render process loss | A killed web content process leaves a blank player | About an hour |
| 3 | Add `allowsAirPlayForMediaPlayback` | AirPlay from the embed on iOS | One line |
| 4 | Keep the screen awake while the hosted player is open | Bluesky does. A web view does not hold the screen on as the native player does (**unconfirmed**) | Under an hour, with `expo-keep-awake`, which is not installed |
| 5 | Offer "Open in YouTube", or in the browser for Vimeo and Loom | A YouTube Premium member plays without ads there, and a private Loom or an age-restricted video plays only where the person is signed in. Mattermost uses this as its only route. This is visible UI, so it needs a design first | Half a day once designed |
| 6 | Read the poster, title and length from each provider's oEmbed on the Server | All three return `thumbnail_url` and `title` without a token. Vimeo and Loom add `duration`. YouTube's does not | Half a day to a day in `linkPreview` |

Not worth building:

- **A YouTube library.** Both maintained ones wrap the same web view and add controls Argo does not use.
- **Vimeo's API for native playback.** It needs each person's own token on a paid plan, and plays only their own uploads.
- **Stream extraction for any provider.** It breaks the terms quoted above, and it breaks in practice when the provider changes its player.

## Not confirmed

- Memory and startup figures for a web view embed against `expo-video`. Nobody publishes them. A measurement on an iPhone and an Android phone would settle how much the web view costs.
- Whether YouTube's embed offers picture in picture, AirPlay or Cast inside a web view. Google's docs are silent.
- What Slack, Discord, Linear, X and Reddit do on phones.
- Loom's embed parameters, and how a private Loom or Vimeo behaves in the web view.
- Whether the desktop App's iframe sends a Referer that YouTube accepts. The identity rule covers desktop apps too, and this research did not check the Electron page's origin.

## Sources

- YouTube: [Required Minimum Functionality](https://developers.google.com/youtube/terms/required-minimum-functionality), [Developer Policies](https://developers.google.com/youtube/terms/developer-policies), [API Services Terms](https://developers.google.com/youtube/terms/api-services-terms-of-service), [terms revision history](https://developers.google.com/youtube/terms/revision-history), [IFrame Player API](https://developers.google.com/youtube/iframe_api_reference), [IFrame revision history](https://developers.google.com/youtube/iframe_api_revision_history), [player parameters](https://developers.google.com/youtube/player_parameters), [Terms of Service](https://www.youtube.com/t/terms), [embed help](https://support.google.com/youtube/answer/171780), `https://www.youtube.com/oembed`
- YouTube players: [youtube-ios-player-helper](https://github.com/youtube/youtube-ios-player-helper), [android-youtube-player](https://github.com/PierfrancescoSoffritti/android-youtube-player), [YouTubePlayerKit](https://github.com/SvenTiigi/YouTubePlayerKit), [react-native-youtube-iframe](https://github.com/LonelyCpp/react-native-youtube-iframe), [react-native-youtube-bridge](https://github.com/react-native-bridges/react-native-youtube-bridge), [react-native-youtube](https://github.com/davidohayon669/react-native-youtube)
- Vimeo: [file links from the API](https://help.vimeo.com/hc/en-us/articles/12427806914577-Get-video-file-and-download-links-from-the-API), [direct links](https://help.vimeo.com/hc/en-us/articles/12426150952593-Direct-links-to-video-files), [API best practices](https://help.vimeo.com/hc/en-us/articles/12427851678097-API-Best-Practices), [player parameters](https://help.vimeo.com/hc/en-us/articles/12426260232977-About-Player-parameters), [Terms of Service](https://vimeo.com/terms), [API License Addendum](https://vimeo.com/legal/service-terms/api), [player.js](https://github.com/vimeo/player.js), [PlayerKit](https://github.com/vimeo/PlayerKit), `https://vimeo.com/api/oembed.json`
- Loom: [Embed SDK](https://dev.loom.com/docs/embed-sdk/api), [downloading](https://support.atlassian.com/loom/docs/download-your-loom-video/), [embedding](https://support.atlassian.com/loom/docs/understand-embedding-videos-gifs-and-thumbnails/), [Atlassian Customer Agreement](https://www.atlassian.com/legal/atlassian-customer-agreement), [Acceptable Use Policy](https://www.atlassian.com/legal/acceptable-use-policy), `https://www.loom.com/v1/oembed`
- Generic: [oEmbed](https://oembed.com/), [Open Graph](https://ogp.me/), [Mux](https://www.mux.com/docs/guides/play-your-videos), [Cloudflare Stream](https://developers.cloudflare.com/stream/viewing-videos/using-own-player/), [expo-video](https://docs.expo.dev/versions/latest/sdk/video/)
- Web views: [react-native-webview reference](https://github.com/react-native-webview/react-native-webview/blob/master/docs/Reference.md), [WebKit video policies for iOS](https://webkit.org/blog/6784/new-video-policies-for-ios/), [Android WebView memory](https://developer.android.com/develop/ui/views/layout/webapps/manage-webview-memory), [Android WebView management](https://developer.android.com/develop/ui/views/layout/webapps/managing-webview), [WKProcessPool](https://developer.apple.com/documentation/webkit/wkwebviewconfiguration/processpool)
- Apps: [Bluesky](https://github.com/bluesky-social/social-app), [Telegram iOS](https://github.com/TelegramMessenger/Telegram-iOS), [Telegram Android](https://github.com/DrKLO/Telegram), [Mattermost mobile](https://github.com/mattermost/mattermost-mobile), [Zulip Flutter](https://github.com/zulip/zulip-flutter), [Notion Help](https://www.notion.com/help/embed-and-connect-other-apps)
- Argo: `docs/research/feed-video.md`, `feed-media-links.ts`, `hosted-player.native.tsx` and `open-video.native.tsx` at `d9851ca43` on `argo/swift-forest-6a6b63`
