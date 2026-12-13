# Phone screen sharing: can an Agent look at the phone while the person uses other apps?

Researched 2026-12-07. Question from Milad: ChatGPT once let you screen record, switch apps and have it see your screen; is that still true, what is the "new screen recording thing in iOS 27", and can Argo do it?

## Short answer

- **ChatGPT:** yes today, but only in Advanced voice on iOS and Android, and Advanced voice retires on 2026-12-11. The replacement, Live, does not do screen sharing. Whether ChatGPT keeps screen sharing after that date is not stated.
- **iOS 27:** it is real and it is ScreenCaptureKit. Apple's docs say it "replaces ReplayKit for screen streaming and mirroring. A broadcast extension is no longer necessary." The app asks for the system content-sharing picker, then reads frames in its own process, in the background if it declares the `screen-capture` background mode. This is a big help to Argo.
- **Android:** MediaProjection in a foreground service. The person consents every time, and a status-bar chip shows while it runs.
- **Argo:** feasible. The Agent should ask for the latest frame through the existing `app.screenshot` Operation, not receive a stream. Argo already has the Operation, the Server relay, the Device switch, the Notice and the Conversation `look` hook. The new work is two native capture modules and one Contracts field.

## Sources

Page dates are given where the page has one. Apple and Microsoft docs pages carry only "© 2026", and the OpenAI and Google help pages show no absolute date, so those are marked "accessed 2026-12-07". "(secondary)" means press or forum reports only, not the vendor.

- OpenAI: [Voice mode FAQ](https://help.openai.com/en/articles/8400625-voice-mode-faq) and [ChatGPT Voice, article 20001274](https://help.openai.com/en/articles/20001274) (accessed 2026-12-07; "Updated: 5 days ago").
- Google: [Talk naturally with Gemini Live](https://support.google.com/gemini/answer/15274899) (accessed 2026-12-07); [Gemini Live tips](https://blog.google/products/gemini/gemini-live-android-tips/) (2025-04-07).
- Microsoft: [Using Copilot Vision](https://support.microsoft.com/en-us/microsoft-copilot/using-copilot-vision-with-microsoft-copilot) (accessed 2026-12-07).
- Apple: [ScreenCaptureKit](https://developer.apple.com/documentation/screencapturekit), [Capturing screen content on iOS](https://developer.apple.com/documentation/screencapturekit/capturing-screen-content-on-ios), [SCContentSharingPicker](https://developer.apple.com/documentation/screencapturekit/sccontentsharingpicker), [ReplayKit](https://developer.apple.com/documentation/replaykit), [RPBroadcastSampleHandler](https://developer.apple.com/documentation/replaykit/rpbroadcastsamplehandler), [RPSystemBroadcastPickerView](https://developer.apple.com/documentation/replaykit/rpsystembroadcastpickerview), [iOS & iPadOS 27 release notes](https://developer.apple.com/documentation/ios-ipados-release-notes/ios-ipados-27-release-notes), [App Store Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) (all accessed 2026-12-07); forum threads [831465](https://developer.apple.com/forums/thread/831465) (June 2026) and [840821](https://developer.apple.com/forums/thread/840821) (August 2026, Apple DTS replies); WWDC26 session [240](https://developer.apple.com/videos/play/wwdc2026/240/).
- Android: [Media projection](https://developer.android.com/media/grow/media-projection), [Foreground service types (Android 14)](https://developer.android.com/about/versions/14/changes/fgs-types-required), [Android 15 behavior changes](https://developer.android.com/about/versions/15/behavior-changes-all), [Android 16 behavior changes](https://developer.android.com/about/versions/16/behavior-changes-all) (all accessed 2026-12-07).
- Argo: GLOSSARY.md (Screen sight, Paired Device, Conversation, Operation), ADR-0064, ADR-0029, and the code named in section 5.

## 1. ChatGPT

**VERIFIED** (OpenAI help, accessed 2026-12-07):

- Voice has three modes: Live, Advanced and Standard. Live "does not support video or screen sharing". Advanced is the only mode that does, "on eligible iOS and Android apps" for eligible subscribers.
- Start: during a Voice conversation tap the more-options menu (the three dots), choose Share Screen, "and follow your device's prompts". Video is a separate camera button.
- Stop: tap the screen-sharing control in ChatGPT, or stop from the system's own screen-sharing controls. Locking the screen also ends screen sharing.
- The voice conversation can keep going in the background while you use other apps, if "background conversations" is on in Settings > Voice. This is how you can "go to different apps".
- Limits: "If you hit a video or screen-sharing limit, you may still continue the voice conversation without that input." The page gives no number. Voice itself is capped per plan over a rolling 24 hours (Plus 3 hours, Pro $100 15 hours, Pro $200 unlimited).
- **Advanced and Standard retire on 2026-12-11.** Anyone still on them is switched to Live, which has no screen sharing.
- Storage: video clips from Advanced are kept with the chat transcript for 30 days. They are used for training only if the person opts in.
- The page does not say what the "device prompts" are, how long a share may run, or which regions are excluded.

**INFERRED:** on iPhone, "follow your device's prompts" is the system broadcast picker (ReplayKit), the one that shows the "Start Broadcast" sheet. OpenAI does not say so. An older help page (found through search, not re-read) excluded the EU, Switzerland, Iceland, Norway and Liechtenstein; check before relying on it.

## 2. Gemini Live, Copilot and others

**Gemini Live** (Google help, accessed 2026-12-07; Android page):
- Two ways in: tap "Turn on screen sharing" on the Live screen, or open Gemini from outside the app ("Hey Google" or a touch) and tap "Share screen with Live".
- "Your full screen is shared with Gemini": no single-app sharing. Sharing stops if Live is put on hold or the screen locks, and does not resume. You must turn on notifications for Gemini Live.
- Stop: back in Gemini, or swipe down and tap "Stop sharing" on the "Screen Sharing" card.
- Rollout began March 2025 on Android, first for Gemini Advanced, then Pixel 9 and Galaxy S25, 18 and over, select countries (Google blog, 2025-04-07).
- iPhone: **(secondary)** press in May 2025 reported camera and screen sharing reaching the Gemini iPhone app, with controls in the Dynamic Island. Not confirmed from Google's own page, which covers Android only.

**Microsoft Copilot Vision** (Microsoft support, accessed 2026-12-07):
- The mobile page describes Vision as camera sharing during a voice chat, "only available during a voice conversation". It "explains what you're showing but doesn't act for you". It does not mention mobile screen sharing and does not say whether content is stored.
- Mobile screen sharing on Android, entire screen only: **(secondary)** Windows Latest, 2025-09-25. Not confirmed from Microsoft's page.

**Pattern across all three:** a live voice session, started by the person, whole screen, stops on lock, system indicator. None of them acts on the phone for the person. They look and talk.

## 3. iOS 26 and iOS 27

### 3a. The ReplayKit broadcast extension (iOS 12 to 26, deprecated at 27)

**VERIFIED** (Apple docs, accessed 2026-12-07):
- `RPBroadcastSampleHandler` receives `CMSampleBuffer` video and audio in an app extension. `RPSystemBroadcastPickerView` is the button that shows the system broadcast picker. The app can point it at one extension with `preferredExtension`.
- The availability metadata on both classes ends at 27.0 ("iOS 12.0 to 27.0" and "iOS 10.0 to 27.0"). That is how Apple's docs mark a deprecation. The ReplayKit overview page itself carries no deprecation text.
- A forum thread titled "Broadcast Extension deprecation in iOS 28" (June 2026) has an accepted Apple answer: ScreenCaptureKit takes over screen sharing "starting in iOS 27", with `SCContentSharingPicker` in place of the broadcast extension.
- The iOS 27 release notes, as fetched, have no ReplayKit or ScreenCaptureKit entry. The deprecation is visible only in the API pages.

**NOT VERIFIED from Apple's pages** (this pass found no primary page for these, so treat them as community knowledge):
- The red recording indicator while a broadcast runs, and the consent steps in the picker.
- The ~50 MB memory limit of the extension. Only Apple Developer Forums posts and third-party write-ups state it (Twilio's sample says "as of iOS 12.2"). Apple's docs do not.
- What the extension does when the host app is backgrounded. The extension is its own process, so it is believed to keep running, but no Apple page says so.

### 3b. ScreenCaptureKit on iOS 27 (new)

**VERIFIED** (Apple docs, accessed 2026-12-07):
- ScreenCaptureKit is available on iOS, iPadOS, tvOS and visionOS 27.0 and later. "ScreenCaptureKit replaces ReplayKit for screen streaming and mirroring. A broadcast extension is no longer necessary."
- Flow: the app presents the system `SCContentSharingPicker`; the person chooses the whole display or, with `presentForCurrentApplication()`, only the app's own windows. The app gets an `SCContentFilter`, builds an `SCStream`, and receives screen frames as `CMSampleBuffer` in its own process. There is also `SCScreenshotManager` for single frames, `SCRecordingOutput` for a file, and `SCClipBufferingOutput`, which keeps up to 15 seconds in memory.
- Apple says to use the system picker "rather than building your own selection UI".
- Keys: add `NSScreenCaptureUsageDescription`, and to capture in the background add the `screen-capture` entry to `UIBackgroundModes`. Apple's sample declares it so "the stream survives backgrounding for full-display capture". The sample also declares `audio` and uses a `playAndRecord` audio session so the microphone tap keeps running.
- The `com.apple.developer.persistent-content-capture` entitlement on this page is macOS 14.4 only, for VNC apps. It does not apply to iOS.

**Open problems from the Apple Developer Forums** (thread 840821, August 2026, Apple DTS replying):
- Without `screen-capture` the stream ends when the app goes to the background, with `SCStreamError` code -3824 (`missingBackgroundMode`).
  - In Argo (2026-12-12): #3204 removed `screen-capture` from `UIBackgroundModes` once, as a value Apple did not recognise. A phone Screen share then stopped the moment the person left Argo, and captures fell back to the Mac's desktop (#3248). The mode is back, and `apps/universal-app/src/lib/apple-handoff-config.test.ts` fails if it is dropped.
- With `screen-capture` in `UIBackgroundModes`, App Store Connect rejected the upload as an "invalid value". Apple DTS said an out-of-date allowlist was "the most likely case" and later that it "should now be resolved". The poster confirmed only that the Info.plist error went away on 2026-08-21, not that -3824 is gone at runtime.
- Separate reports (secondary: forum posts): `minimumFrameInterval` and `queueDepth` are documented for iOS 27 but marked unavailable in the iOS 27 SDK, so the frame rate cannot be throttled in configuration; and `RPSampleBufferType.audioApp` is deprecated at 27.

**NOT VERIFIED:** whether iOS 27 shows a system indicator while a ScreenCaptureKit stream runs, how the picker words consent, how long a stream may live in the background, and whether Apple limits the in-process memory. No Apple page I read says. Check on a device.

### 3c. Apple Intelligence and App Intents "screen awareness"

**VERIFIED** (WWDC26 session 240, accessed 2026-12-07): "onscreen awareness" lets an app annotate its own views with App Entities (through `NSUserActivity` for one primary item, or view annotations for several) so Siri can resolve "this" and "that". Other apps act on an entity only after the owning app exports it with `Transferable`.

This does not let Argo see other apps. It is a way for an app to tell Siri what its own screen means. It would be useful only for making Argo's own Screens visible to Siri. I found nothing in the pages read that opens another app's onscreen content to a third-party app, and nothing on Visual Intelligence for third parties. Not covered here.

### 3d. App Store Review Guidelines

**VERIFIED** (guidelines page, accessed 2026-12-07; the last 14,000 characters were not read):
- **2.5.14:** apps "must request explicit user consent and provide a clear visual and/or audible indication when recording, logging, or otherwise making a record of user activity", including screen recordings.
- **5.1.2(i):** "You must clearly disclose where personal data will be shared with third parties, including with third-party AI, and obtain explicit permission before doing so."
- **5.1.1:** a privacy policy that says what is collected and why; purpose strings that "clearly and completely describe your use of the data"; data minimization.
- **2.5.4:** background services only for their intended purposes; `screen-capture` is not in the list of examples, but the list ends "etc.".

Sending the screen to an Agent is sharing with third-party AI. Both 2.5.14 and 5.1.2 apply.

## 4. Android: MediaProjection

**VERIFIED** (developer.android.com, accessed 2026-12-07):
- **Consent:** "Your app must request user consent before each media projection session." One `MediaProjection` token is used once. On Android 14 and later, `createVirtualDisplay()` throws `SecurityException` if the same intent result is reused or `createVirtualDisplay()` is called twice on one projection. So every start needs a fresh dialog.
- **Foreground service:** on Android 14 and later (targeting 14+) declare `foregroundServiceType="mediaProjection"` and the `FOREGROUND_SERVICE_MEDIA_PROJECTION` permission. Call `createScreenCaptureIntent()` and get the grant before starting the service; then call `getMediaProjection()`. Google Play also asks for the foreground service types in Play Console.
- **Single app or whole screen (Android 14+):** the dialog offers a single app window or the entire screen by default. An app may opt out with `createConfigForDefaultDisplay()`. Single-app sharing excludes the status bar, navigation bar and notifications. Manufacturers may override an opt-out.
- **Status chip (Android 15 QPR1 and later):** "a status bar chip that is large and prominent" shows while projecting. Tapping it stops the share. Projection also stops when the screen locks.
- **Stops:** the `onStop()` callback fires when the person stops it, the screen locks, another projection starts, or the process dies. After that the projection cannot make a new virtual display.
- **Android 15, screen-share protection:** notification content is hidden during screen sharing (the public version is shown if the app sets one); sensitive content such as password input is hidden from remote viewers; activities of apps that post a notification with a detected one-time code are hidden; apps can mark views with `setContentSensitivity`. The default system screen recorder is exempt.
- **Android 16:** the all-apps behavior-changes page has no MediaProjection change. I did not read the page for apps targeting 16.

**INFERRED:** the Android 15 protection is written for "remote viewers" and "screenshare". It most likely applies to any MediaProjection consumer, because the system cannot tell a recorder app from a call app, but the page names only the exempt system recorder. Test on a device.

## 5. How Argo could do it

### 5a. What already exists (read in this repo, 2026-12-07)

- **The Operation.** `app.screenshot(deviceId?)` is `act` tier, in `packages/contracts/src/operations/app.ts`. Without `deviceId` it asks the desktop App for the Server Device's whole screen. With the ID of a Paired Device on iOS or Android it returns the foreground Argo window only (ADR-0064, amendment 2026-12-03).
- **The result.** `AppScreenshotResult` in `packages/contracts/src/operations/screen-sight.ts` is `captured` (JPEG or PNG), `refused` (off), `not_opened` or `not_available`. A mobile image may not exceed 1,048,576 base64 characters.
- **The relay.** `packages/engine/src/screen-sight/screen-sight.ts`: the Server sends a `capture` event to the one phone Connection for that Device, the App answers once, with a 10 second timeout. One Notice is written into the requesting Session's Feed for every attempt (`notices.ts`). The picture is never stored and never drawn in the Feed.
- **The phone capture.** `apps/universal-app/modules/argo-window-capture` draws the active window with `drawHierarchy`, to a JPEG no longer than 1,280 px on its long side, and returns nothing when the App is not active. It can see only Argo itself. That is the limit Milad is asking to remove.
- **The switch.** "Screen sharing" under Settings, Agent access, off by default per Device, checked at capture time.
- **The voice.** ADR-0064: a Conversation belongs to the Server and speaks for one Session. The Voice provider interface already has an optional `look`, and a `frame.requested` event. ADR-0064 records that GPT-Live "reports that it cannot send an image", so today only Agents see the picture.
- **No extension, no capture code.** I found no ReplayKit, ScreenCaptureKit or MediaProjection reference in `apps`, `packages` or `docs`. ADR-0029 sets the iOS floor at 18, so ScreenCaptureKit (27 and later) cannot be the only iOS path.

### 5b. Recommended design

**One idea: the person starts a "phone screen share"; while it runs the App keeps only the newest frame in memory; the Agent asks for it with the Operation it already has.**

1. **No stream to the Server.** The App holds one frame, downscaled. A request for a frame converts that frame to a JPEG at the same 1,280 px cap and answers over the existing Connection. A frame that old is at most about a second old. Nothing leaves the phone between requests. This is also what the Agent needs: Agents think in turns, not in video.
2. **Same Operation, one added answer.** `app.screenshot` with a phone `deviceId` returns the whole phone screen when a share is running, and the Argo window as today when it is not. Add `source: 'phone_screen' | 'argo_window'` to `captured`, so the Agent knows what it looks at, and a `not_sharing` reason to `not_available` so the Agent can say "ask the person to start sharing". No new Operation.
3. **iOS.**
   - iOS 27 and later: a small Expo native module, next to `argo-window-capture`, that presents `SCContentSharingPicker` for the full display, runs one `SCStream` in the main app and keeps the latest sample buffer. It needs `UIBackgroundModes` `screen-capture` and `NSScreenCaptureUsageDescription`. No extension target.
   - iOS 18 to 26: a ReplayKit broadcast extension (a new app extension target, with a shared app-group container to pass frames to the App, and the memory ceiling that goes with it). It is the largest single piece and the path Apple has deprecated. **Recommendation: v1 is iOS 27 only**, and the 18 to 26 path waits until it is clear how many people need it. This is a new decision against ADR-0029's reasoning, so ask before building (see 5d).
4. **Android.** A Kotlin module in the same shape: a foreground service of type `mediaProjection`, started after `createScreenCaptureIntent()` is granted each time; a `VirtualDisplay` into an `ImageReader` at about 720 px on the long side; keep the latest image; stop on `onStop()`. Let the person choose single app or whole screen, because Android 14 offers both. Add the foreground service declaration for Play Console.
5. **Start and stop belong to the person, in Argo.** One "Share my screen" control: in the Conversation (so "look at my screen" and starting the share are one flow) and in Settings, Agent access. Argo's own control never starts a share by itself. An Agent that finds no share running tells the person in the Session, through the Notice, and the person starts it.
6. **The voice.** Reuse the `look` path: when the call can take an image the Engine asks the App for a frame, as it does for the desktop today. Until GPT-Live can take an image, the voice hands the work to the Session's Agent, which calls `app.screenshot`.

### 5c. Privacy

- **Consent.** The system asks every time on both platforms (the iOS picker; the Android dialog, each session). App Review 2.5.14 and 5.1.2 need explicit consent and a clear indicator, so Argo should not add a "no prompt" path here. ADR-0064 says "Nothing asks the person before a capture" for the desktop and the Argo window. That decision was about a picture of Argo's own window or a desktop the person already trusts. A whole phone screen across other apps is a different risk, so the system sheet is the consent and the existing switch stays the second gate. This needs the owner's decision.
- **Disclosure.** The privacy policy and the iOS purpose string must say the screen goes to the Agent's provider (App Review 5.1.2(i)). The Notice per capture stays.
- **Indicator.** Android shows its chip (15 QPR1 and later). iOS 27's indicator is not documented in what I read. Argo should add its own: a persistent "Sharing your screen" row on the Conversation and the Session, with a Stop button. The Android chip and the iOS system indicator are not Argo's to draw.
- **Auto-stop.** Stop when the screen locks (both platforms already do), when the Conversation ends, and after an idle period with no frame requested. The idle period is a design choice for the owner.
- **Kept.** Nothing: one frame in memory, replaced by the next, dropped when the share stops. Never in the Feed, Tool call history or Blob storage, as ADR-0064 already says. The Agent's model provider may keep what it is sent, under that provider's terms; that is not in Argo's control.
- **Sensitive content.** Android 15 and later hides notification content and password input from the capture (see section 4, inferred to apply). On iOS, nothing in the pages read hides secure fields. In v1 say plainly in the start sheet that Argo cannot hide passwords or banking apps on iOS; later options are a pause button and refusing a frame while a secure text field is focused, if the system exposes it. Not checked.
- **Cost.** A running stream keeps the screen compositor and a foreground service or background mode alive; I did not measure it. Start low: about 720 px, no more than one or two frames a second, dropped in the handler, because the frame-rate setting is flagged unavailable on iOS 27. Hold only one buffer. Then measure battery and heat on a device before shipping (`docs/agents/profiling.md`). Bandwidth is near zero between requests; one frame is at most 1 MiB.

### 5d. Size of a first version, and what it reuses

Reuses: the Operation and its Contracts types, the Server relay and timeout, the Notice, the Device switch and Agent access page, the 1,280 px JPEG limit and size check, `ConnectionRequests` for the one phone Connection, the `look` hook, and the module layout of `argo-window-capture`.

New work, in order of size:
1. Android module and service, with manifest changes (medium).
2. iOS 27 ScreenCaptureKit module, `Info.plist` keys, and a test on a real iPhone running 27 to settle the open questions in 3b (medium; the biggest unknown is the background behaviour and the indicator).
3. Contracts: `source` and `not_sharing`, plus Notice wording and tests (small).
4. The start/stop control and sharing row, drawn by Milad's design, not invented here (small to medium; needs Paper options first).
5. iOS 18 to 26 broadcast extension (large; defer).

**Questions for Milad before building:**
- Is it acceptable that v1 is iOS 27 and Android only, against ADR-0029's iOS 18 floor?
- The whole-phone share uses the system consent every time, unlike the "no prompt" rule in ADR-0064's screen sight. Confirm.
- Idle auto-stop: how long?

## 6. Not found

- OpenAI's date for the retirement of screen sharing beyond 2026-12-11, and whether Live will gain it.
- Apple's text on an iOS 27 capture indicator, the picker's consent wording, the in-process memory limit, and any limit on how long a stream may run in the background.
- A current Apple page for the ReplayKit red indicator and the 50 MB extension limit.
- Anything on Visual Intelligence for third-party apps.
- Google's own iPhone page for Gemini Live screen sharing, and Microsoft's own page for mobile screen sharing in Copilot.
