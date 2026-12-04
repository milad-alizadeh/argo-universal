# Video in the Feed

Research date 2026-12-01, for [#2794](https://github.com/milad-alizadeh/argo-universal/issues/2794). Argo source checked at `83eedf036`, and the Feed rebuild on `argo/rapid-meadow-c6f807` at `1ca1ffac5` (ADR-0069, in flight). A claim marked **unconfirmed** has no primary source yet.

## Recommendation

- **Nothing plays at rest.** The Feed draws a poster image, a play mark and a duration. A player exists only after the reader presses a poster, and only one exists at a time. It unmounts when its row leaves the view. Scrolling therefore never creates a player, a WebView or a video download.
- **A poster keeps its row's height.** The card's aspect ratio is fixed before anything loads (16:9, or the Blob's stored `width` and `height`), so a row keeps the height of its first layout, as ADR-0069 requires.
- **Local video plays with `expo-video`**, which the kit's `Video` primitive already uses for Plugins. It is the Blob the Server already stores. No new player library.
- **One transport.** `GET /blobs/:id` gains HTTP range requests, reusing the Plugin asset route's range code. A paired phone reads the video over the encrypted channel it already uses for every Blob, never by a new URL.
- **Hosted video plays in its provider's own embedded player**, in a WebView, after a press. YouTube's terms require that. The poster and title come from the Server's existing `linkPreview.get`, so the phone does not contact the provider until the reader presses play.
- **An Agent's local recording becomes a Blob.** When an Agent message names a local media file, the Engine copies it into the Blob store, the same answer #2792 needs for images. This needs Milad's decision on which folders qualify.

## What exists today

| Piece | Where | Fact |
| --- | --- | --- |
| Video player | `packages/kit/src/primitives/content/video/video.native.tsx` | `useVideoPlayer` and `VideoView` from `expo-video ~58.0.12`, source from `useMediaUri`. Web draws `<video>` |
| Feed images | `packages/client/src/features/feed/components/feed-image.tsx` | React Native `Image`, URI from `useBlobUrl()`; a 120 by 84 thumbnail that opens a lightbox (#2768) |
| Blob read | `packages/engine/src/engine/blob-response.ts:51` | `200`, `application/octet-stream`, whole file. No `Range`, no `Accept-Ranges`, the stored MIME type is ignored |
| Range code | `packages/engine/src/engine/asset-transfer.ts`, `asset-range.ts` | Plugin assets already answer `HEAD`, `206` with `Content-Range`, `416` and `If-Range` |
| Server Device URL | `connection/api/trpc/blob-url.ts:47` | `http://127.0.0.1:<port>/blobs/<id>`. Electron's main process adds the bearer token on `/blobs/` (`apps/desktop/src/main/server-token.ts`) |
| Paired Device | `connection/api/channel/channel-media.ts:76` | No HTTP URL. Each Blob is fetched whole over the Noise channel, held in memory, then written to `Paths.cache/argo-media/<serverId>` and drawn as `file://`. The cache holds 128 MiB per Server |
| Video Attachment | `user-message/reference-chips.tsx` | A `resource_link` with a `blob` and `mimeType: video/mp4`, drawn as a file chip (#2782) |
| Markdown images | `kit/.../markdown/inline-tokens.tsx:97` | No image renderer: `![a](…)` draws its alt text. Links allow only http, https and mailto |
| Link previews | `engine/src/link-preview/` | The Server reads OpenGraph and stores `og:image` as a Blob. Phones never request previews today (`kit/.../link-preview.tsx:4`) |
| WebView | none | `react-native-webview` is not installed |
| Feed visibility | `feed/components/feed-row-visibility.tsx` | Legend's `useViewability` sets `FeedRowVisible`, on iOS only |

## How a phone reaches a local video

A phone has no HTTP address for its Server. Every Blob reaches it as an HTTP/1.1 exchange inside the encrypted channel (ADR-0045), and the channel's identity is the authentication. That is the transport to keep: the request below is the same `GET /blobs/<id>` on the same listener, with a `Range` header.

```text
Server Device (desktop, web on loopback)
  VideoView / <video>  ──GET /blobs/<id>, Range──▶  127.0.0.1  ──▶ 206 Partial Content
  (Electron adds the bearer token; the player seeks by itself)

Paired Device (phone)
  press poster ─▶ channel media: GET /blobs/<id>, Range: bytes=a-b  (repeated, 4 MiB at a time)
               ─▶ append each part to the cache file          (bounded memory)
               ─▶ VideoView plays file:// when the file is whole
```

### The Server

`GET /blobs/:id` answers `HEAD` and `Range` through `transferAsset`'s code, moved to a shared module, and sends the stored MIME type, `Accept-Ranges: bytes` and an ETag (the id is the SHA-256, so it never changes). RFC 9110 requires a single-part `206` to carry `Content-Range` ([§15.3.7](https://www.rfc-editor.org/rfc/rfc9110.html#name-206-partial-content)) and a `416` to carry `bytes */<length>` ([§15.5.17](https://www.rfc-editor.org/rfc/rfc9110.html#name-416-range-not-satisfiable)).

Apple's players depend on it. AVFoundation says a media resource whose host does not support byte ranges "may fail" to load ([isByteRangeAccessSupported](https://developer.apple.com/documentation/avfoundation/avassetresourceloadingcontentinformationrequest/isbyterangeaccesssupported)), and a WebKit engineer states that iOS and macOS media playback needs a `206` with a well-formed `Content-Range` ([WebKit 284443](https://bugs.webkit.org/show_bug.cgi?id=284443)). Media3's progressive guide is silent on ranges (**unconfirmed** for Android). On the Server Device this alone makes desktop and web playback seekable.

### The phone

`expo-video` takes a URL and, on iOS and Android, request `headers` ([VideoSource](https://docs.expo.dev/versions/latest/sdk/video/#videosource)). It has no hook for a custom byte source, so it cannot read through the channel directly. Two ways keep the one transport:

1. **Fetch, then play (recommended first).** Pressing the poster starts a ranged read over the channel, appending fixed parts to the cache file, so memory stays bounded where `channel-media` now holds the whole body. The poster shows progress, and the player starts from `file://` when the file is complete. Seeking is then local and free. A screen recording of a minute is a few tens of MiB, a few seconds on home Wi-Fi. Video needs its own cache allowance, since one 500 MiB Attachment would evict every image in the 128 MiB cache.
2. **Stream while fetching (later, if needed).** A native byte source in the `argo-channel` module, serving the player's range requests from the channel (`AVAssetResourceLoaderDelegate` on iOS, a Media3 `DataSource` on Android). It plays before the file is whole but is native code twice, and `expo-video` does not expose either hook, so it means a player of our own. Only worth it if long videos are common.

A loopback HTTP server inside the App would also work, but it is a second listener and a second auth path, so it is not proposed.

### Posters and duration

A poster must not need the video. Two sources:

- **Composer Attachments**: the phone already holds the file when the user attaches it. `generateThumbnailsAsync` returns a frame on iOS and Android ([docs](https://docs.expo.dev/versions/latest/sdk/video/#generatethumbnailsasynctimes-options)); upload it as an image Blob beside the video, with the duration. Web can draw a `<video>` frame to a canvas.
- **Agent recordings and URLs**: the Server would need a frame extractor. Node has none, and the Server runs on macOS, Windows and Linux, so this needs a decision (a bundled `ffmpeg`, or a platform tool). Until then the card draws a plain dark frame with the name, and no duration.

### Agent recordings

An Agent writes `![demo](/tmp/run/demo.mp4)` or a `file://` link, or returns an ACP `resource_link`. The phone cannot open that path (#2792). The Server must not serve arbitrary paths, so the Engine copies a referenced media file into the Blob store when it stores the message, and the Feed draws it by its `BlobRef`, as it draws Attachments. The ACP mapper already marks this missing step: "Image output requires stored Blob materialization" (`engine/src/feed/acp/content.ts:122`). Open: which folders qualify (the Session's Checkout and the OS temporary folder are the obvious pair), and a size cap.

## Hosted video

| Source | How it plays | Poster and title |
| --- | --- | --- |
| Direct `.mp4`, `.mov`, `.webm`, `.m3u8` | `expo-video` with the URL; HLS works natively | No frame until played (**the Server cannot fetch a frame**, as above). The card shows host and name |
| YouTube | Official IFrame player in a WebView | `linkPreview.get` reads `og:image` and `og:title` server-side |
| Vimeo, Loom | Their embed iframe in a WebView | The same. Their oEmbed endpoints are **unconfirmed** from primary docs |

YouTube's rules decide the shape ([Required Minimum Functionality](https://developers.google.com/youtube/terms/required-minimum-functionality), [Developer Policies](https://developers.google.com/youtube/terms/developer-policies)):

- Use the embedded player in an OS WebView, and set the app's identity as the Referer (a `baseUrl` on the loaded HTML). Without it, the player shows error 153 ([IFrame API](https://developers.google.com/youtube/iframe_api_reference)).
- The player is at least 200 by 200 points. A full-width 16:9 card on a 402-point phone is about 203 points tall after the Feed's gutters, so it fits; a narrower card does not.
- No overlays on the player, no change to its controls, no stream extraction, no caching, no background play.
- Autoplay waits until more than half the player is visible, and only one YouTube player autoplays at a time. A press to play avoids both questions.
- `playsinline=1` keeps an iOS WebView player inline; the default is full screen ([player parameters](https://developers.google.com/youtube/player_parameters)).
- Privacy-enhanced mode is `youtube-nocookie.com` ([YouTube Help](https://support.google.com/youtube/answer/171780)). With `autoplay=1`, "data collection also occurs on page load", which supports loading the player only on a press.

A thumbnail that starts playback must be at least 120 by 70 points (the same page).

### WebView cost

`react-native-webview` is a native dependency, so adding it means a new development build. Inline playback on iOS needs `allowsInlineMediaPlayback` (default false) and `mediaPlaybackRequiresUserAction={false}` once the press has happened; Android full screen needs `allowsFullscreenVideo` ([Reference](https://github.com/react-native-webview/react-native-webview/blob/master/docs/Reference.md)). iOS can end a WebView's content process to free memory (`onContentProcessDidTerminate`), so each WebView costs a process. No primary source gives a per-WebView memory figure (**unconfirmed**), which is a reason to allow one at a time. A press-to-open full-screen sheet is the cheapest shape: the WebView never lives inside a recycled Feed row.

## Playback in a long Feed

- **Legend List** ([v3 docs](https://legendapp.com/open-source/list/v3/), 3.9.2 on the rebuild branch): `useViewability(callback, configId)` reports an item's visibility to that item, `useRecyclingState` "automatically resets the state when an item is recycled", and `recycleItems` warns that "if your list items have internal state there is potential for state to carry over". So a row's "playing" state is `useRecyclingState`, and a recycled cell never inherits a player.
- **Visible only**: `FeedRowVisible` already carries `useViewability` for each row on iOS. Video rows on Android and web need the same report; the provider is a `Fragment` there today.
- **One player**: a Feed-level "playing" slot holds one key. Pressing another poster, the row leaving view, or the screen losing focus clears it, and the `VideoView` unmounts, which releases the player (`useVideoPlayer` cleans up on unmount; `createVideoPlayer` would need `release()`).
- **Load without a jank frame**: on iOS, `replace()` loads on the UI thread and "can cause lag"; `replaceAsync()` does not ([docs](https://docs.expo.dev/versions/latest/sdk/video/#replaceasyncsource)). Create the player with the source, or use `replaceAsync`.
- **Audio**: a pressed video plays with sound. `audioMixingMode` defaults to `auto`; whether that ducks other audio is **unconfirmed**. Muted autoplay is not proposed.
- **No rebuild-sensitive surprises**: `expo-video` is already in the native build. Picture in picture needs the config plugin's `supportsPictureInPicture`, which adds `audio` to `UIBackgroundModes` and needs a rebuild; only one player can be in picture in picture.

## Inline or full screen

Apple's video guidance asks for the original aspect ratio and, for a custom player, the system player's behaviour ([HIG: Playing video](https://developer.apple.com/design/human-interface-guidelines/playing-video)). It says nothing for iOS about inline feeds or muted autoplay (**unconfirmed**). `VideoView`'s `nativeControls` gives the system controls inline and is always on in full screen; `enterFullscreen()` opens the system player. The three Paper options differ here:

| Option | At rest | On press | Cost in the Feed |
| --- | --- | --- | --- |
| A · Inline card | Full-width 16:9 poster | Plays in the card, system controls, full screen from the controls | One player or WebView inside a recycled row |
| B · Poster, full screen | Thumbnail beside the image thumbnails | Opens a full-screen player, like the image lightbox | None: no player ever lives in a row |
| C · Media row | A flat row: small poster, title, source and duration | Opens below the row, inline | One player; the row grows on the press, measured in the same commit (`useSyncLayout`) |

## Decisions

Milad decided these on 2026-12-01 (#2794):

1. Option B: a poster thumbnail in the Feed row. A press opens a full-screen player, as an image opens in the lightbox. The Feed row holds no player.
2. Folders: the Server copies an Agent's local media into Blobs only from the Session's Checkout, the operating system's temporary folder and `/tmp`. Each folder and the file are resolved to their real paths, so a link that leads out is refused. Images use the same rule, which fixes #2792.
3. Posters: an existing poster is used first, the link preview's image for a hosted video. Otherwise the Server makes a frame for a local video with ffmpeg or Quick Look, caches it, and falls back to a name-only card.
4. Hosted video ships in the first build. It needs a new development build for `react-native-webview`. The phone loads the hosted player lazily (an ADR-0017 exception), so a build without it still plays local video.
5. Images follow the same rules. A Markdown image or image link on the web draws from its address on the Device, and a local path goes through the same allow-list. Both open in the image lightbox.

Milad amended the image policy on 2026-12-03. An image named in a settled Agent message can refer to a regular file anywhere the Server can read. The Server checks that the message names the destination in Markdown image syntax, a link, or an inline-code path. It identifies the image from its bytes and applies the 20 MiB image limit before serving the Blob through the App's Connection. Other local media references retain the folder rule above. For an online image, the App tries the address first. If that fails, the Server can fetch the public address with the same network checks as link previews and store the verified image as a Blob.

## Sources

- expo-video: https://docs.expo.dev/versions/latest/sdk/video/
- react-native-webview: https://github.com/react-native-webview/react-native-webview/blob/master/docs/Reference.md, https://docs.expo.dev/versions/latest/sdk/webview/
- RFC 9110: https://www.rfc-editor.org/rfc/rfc9110.html
- Apple: https://developer.apple.com/documentation/avfoundation/avassetresourceloadingcontentinformationrequest/isbyterangeaccesssupported, https://developer.apple.com/design/human-interface-guidelines/playing-video
- WebKit: https://bugs.webkit.org/show_bug.cgi?id=284443
- YouTube: https://developers.google.com/youtube/iframe_api_reference, https://developers.google.com/youtube/player_parameters, https://developers.google.com/youtube/terms/required-minimum-functionality, https://developers.google.com/youtube/terms/developer-policies, https://support.google.com/youtube/answer/171780
- oEmbed: https://oembed.com/
- Legend List: https://legendapp.com/open-source/list/v3/, https://github.com/LegendApp/legend-list
- Argo: `docs/research/video-attachment-transfer.md`, `docs/research/feed-list-architecture.md` and ADR-0069 on `argo/rapid-meadow-c6f807`
