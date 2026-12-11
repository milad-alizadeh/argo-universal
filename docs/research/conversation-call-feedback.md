# Conversation call feedback: connecting indicator, haptics and sounds on the phone

Researched 2026-12-07. Question: when the person starts a Conversation on a phone, how should Argo show that it is connecting, and which haptic and sound should answer Start, mute, unmute and End? Research only. Nothing here is designed or built.

## Sources

- **Apple**: [HIG, Playing haptics](https://developer.apple.com/design/human-interface-guidelines/playing-haptics) and [HIG, Playing audio](https://developer.apple.com/design/human-interface-guidelines/playing-audio). Both were read through the HIG JSON endpoint.
- **Android**: [`HapticFeedbackConstants`](https://developer.android.com/reference/android/view/HapticFeedbackConstants).
- **Expo**: [expo-haptics](https://docs.expo.dev/versions/latest/sdk/haptics/) and [expo-audio](https://docs.expo.dev/versions/latest/sdk/audio/).
- **ChatGPT**:
  - [Voice mode FAQ](https://help.openai.com/en/articles/20001274-chatgpt-voice-mode-faq). help.openai.com blocks fetches, so this rests on a fetch summary and search snippets.
  - The ChatGPT desktop app's `app.asar` on this Mac (`/Applications/ChatGPT.app`, dated 2026-11-28), read with read-only byte searches. Citations name the asset file or the message id.
- **Gemini**: [Gemini Live help](https://support.google.com/gemini/answer/15274899).
- **Argo**: `packages/client/src/features/conversation`, `packages/client/src/features/composer`, `packages/kit`, GLOSSARY.md and ADR-0064, at `fa920b704`.
- "(secondary)" marks a claim backed only by press. "Unconfirmed" means no source was found.

## 1. What the products do

### ChatGPT (iOS and Android)

- **Controls.** The FAQ says to "select the microphone control to mute or unmute yourself" and to "select the exit control to end the Voice conversation". The voice model is named GPT-Live-1.1.
- **Where voice appears.** Since November 2025, voice runs inside the chat by default. A full-screen Separate Mode with the blue orb is still a setting ([TechCrunch](https://techcrunch.com/2025/11/25/chatgpts-voice-mode-is-no-longer-a-separate-interface/), [MacRumors](https://www.macrumors.com/2025/11/26/chatgpt-voice-mode-update-seamless-chat/), secondary).
- **Failure.** The FAQ's only connection text is a "Voice couldn't connect" section: check the network, then restart the app.
- **Connecting state and how long it takes.** No official text or image describes it. Unconfirmed.
- **Sounds.** A 2024 community request asks for a way to turn the voice sound effects off, so the sounds exist and cannot be disabled ([community post](https://community.openai.com/t/mute-option-quiet-mode-for-chatgpt-voice-chat/775797), secondary). Which sound plays on which event on mobile is unconfirmed. The desktop bundle below is the best evidence.
- **Haptics.** Unconfirmed.

### ChatGPT desktop app (the same voice as the Codex app)

The asset list in the bundle names one sound per call event:

| File | Size | What the code does with it |
|---|---|---|
| `assets/realtime-start.f21d8591d9.wav` | | Start of a voice chat, by its name |
| `assets/realtime-end.f5d964b6ea.wav` | | End, by its name |
| `assets/realtime-voice-mute.2bb33eaf17.wav` | 241,742 B | One function plays mute when muted is true and unmute when it is false: `function R(e){C(e?s:l)}`. Each call creates a new `Audio` and plays it |
| `assets/realtime-voice-unmute.ab94d721c9.wav` | 241,742 B | Same function |
| `assets/pause.8eb383f6c7.wav`, `assets/resume.b3a9147e6d.wav` | | Pause and resume |

- **A second sound set**, newer by its file names: `connected_2026_05_r2.*.ogg` (about 14 KB), `hangup_2026_04_09.*.ogg`, `button_down.*.ogg`, `button_up_on.*.ogg`, `button_up_off.*.ogg` and `error.*.ogg`.
- **What the two sets show.** OpenAI plays a distinct sound for connected, hang-up, mute and unmute, and gives on and off different sounds.
- **Text strings.** "Connecting…" appears 17 times in the bundle. "Starting voice chat", "Unable to start voice chat" (`realtime.startError`) and "Voice chat connection failed" (`realtime.connectionError`) are also there. Which screen draws "Connecting…" was not traced.
- **Haptics.** The bundle has a `triggerHaptic` host method, which looks like a bridge for a mobile host. Nothing ties it to voice events.

### Gemini Live (Android and iOS)

- **Controls.** The help page lists these:
  - Start from the Live button, by swiping, or by saying "Hey Google, let's talk Live".
  - Mute turns the microphone off while Gemini keeps talking. Unmute turns it back on.
  - End, or swipe right. On a locked phone, the "Live with Gemini" notification has "End Live mode".
- **Mute replaced hold.** In December 2025 a microphone mute toggle replaced Pause/Hold, on Android first ([9to5Google](https://9to5google.com/2025/12/12/gemini-live-mute/), secondary).
- **Haptics.** The Android 16 QPR1 beta played a light vibration with the Gemini overlay's launch animation, as the screen edges shrink ([9to5Google](https://9to5google.com/2025/06/14/android-16-qpr1-beta-gemini-launch/), secondary). Haptics inside Live are unconfirmed.
- **Sounds and connecting state.** Unconfirmed.

**What is missing.** No official screenshot or recording of either product's connecting state was found. Before a design is picked, a 30-second screen recording of each app on a real phone (tap → live → mute → unmute → end, with sound on) would settle the timing and the sounds. Leads for a designer (secondary, not checked for images): [TechCrunch 2024 orb](https://techcrunch.com/2024/09/24/openai-rolls-out-advanced-voice-mode-with-more-voices-and-a-new-look), [TechCrunch in-chat voice](https://techcrunch.com/2025/11/25/chatgpts-voice-mode-is-no-longer-a-separate-interface/), [Android Central on Gemini Live](https://www.androidcentral.com/apps-software/ai/i-barely-use-chatbot-after-trying-new-gemini-live), [9to5Google Gemini launch](https://9to5google.com/2025/06/14/android-16-qpr1-beta-gemini-launch/).

## 2. Platform rules

### Apple HIG

- **Haptics.**
  - "Use system-provided haptic patterns according to their documented meanings."
  - Impact feedback is a collision, scaled by size (light, medium, heavy) or by material (rigid or soft).
  - Notification success means "a task or action has completed". Warning and error mean the action produced a warning or failed.
  - Selection is for values changing.
  - Keep haptics short, consistent and optional. Pair them with other feedback, and do not overuse them.
  - Make sure haptics do not disrupt "the camera, gyroscope, or microphone".
- **Sounds.**
  - "Use the system's sound services to play short sounds and vibrations."
  - Never rely on sound alone.
  - In silent mode, people expect nonessential sounds, such as audible feedback, to stay quiet.
  - The Play and Record category ignores the silence switch. That is the category a Conversation runs in, so a mute sound would play even when the phone is set to silent.

### Android

| Constant | Meaning |
|---|---|
| `CONFIRM` | "confirmation or successful completion of a user interaction" |
| `REJECT` | Rejection or failure |
| `TOGGLE_ON` / `TOGGLE_OFF` | "toggled a switch or button into the on/off position" |
| `VIRTUAL_KEY` | Pressed an on-screen key |
| `LONG_PRESS` | A long press that performs an action |

### Expo (installed: `expo-haptics ~58.0.8`, `expo-audio ~58.0.12`)

- **iOS haptics.** `impactAsync` takes Light, Medium, Heavy, Rigid or Soft. `notificationAsync` takes Success, Warning or Error. `selectionAsync` takes no argument.
- **Android haptics.** `performAndroidHapticsAsync(AndroidHaptics.*)` uses the device's haptics engine and needs no `VIBRATE` permission. The docs prefer it on Android over the vibrator-based `impactAsync`. Its values include `Confirm`, `Reject`, `Toggle_On`, `Toggle_Off`, `Virtual_Key` and `Long_Press`.
- **When iOS plays no haptic.** It plays nothing in Low Power Mode, when system haptics are off in Settings, or "when the camera or dictation is active".
- **Haptics during a call (important).** iOS turns off haptics and system sounds while an audio session records. Turning them back on takes `AVAudioSession.setAllowHapticsAndSystemSoundsDuringRecording(true)`, which defaults to false. Neither `react-native-webrtc` nor `expo-audio` in this repo sets it, and nothing in `apps/universal-app/modules` does. Sources: [developer forum](https://developer.apple.com/forums/thread/672371), [DEV article](https://dev.to/maxnxi/haptic-feedback-and-avaudiosession-conflicts-in-ios-troubleshooting-recording-issues-2ocl), [Zenn note on call order](https://zenn.dev/fromkk/articles/c79ebea77a813b). All three are secondary. Apple's own reference page was not reached.
  - So a mute or End haptic during a live call will probably do nothing on iPhone until a native module sets the flag after WebRTC configures the session. Check this on a device first.
- **Sounds.**
  - `useAudioPlayer(require(...))` plays a bundled file and is released on unmount. `createAudioPlayer` creates a player that outlives a screen and must be `release()`d.
  - Expo has no API for iOS system sounds (`AudioServicesPlaySystemSound`). A system sound would need a native module, and the recording rule above mutes system sounds anyway.

## 3. What Argo does today

- **Start.**
  - Pressing the voice button calls `placedConversation.place()` (`packages/client/src/features/conversation/hooks/use-conversation-reads.ts:137`).
  - The page then draws a placeholder call with `status: 'connecting'` until the Server's call arrives (`stores/placed-conversation.ts:82-99`).
  - Meanwhile `AppConversation` sets the audio mode, opens the microphone, makes the offer, waits for the Server's start, then applies the answer (`stores/app-conversation.ts:36-120`, `stores/phone-conversation-audio.ts`).
  - The call turns `connected` only when the provider reports that it joined (`ConversationPhase`, `packages/contracts/src/conversation/index.ts:13`).
- **What connecting looks like on a phone.**
  - The voice button becomes End right away.
  - On iOS, End's X uses SF Symbols' `breathe` pulse (`composer/components/composer/composer-native-conversation-actions.ios.tsx:201, 239-241`).
  - Elsewhere, `PendingBreath` fades and scales the glyph (opacity 0.45, scale 0.9, 900 ms a breath), and the button reports `aria-busy` (`composer-primary-action.ts:48-56`, `packages/kit/src/primitives/actions/icon-button/pending-breath.tsx`).
  - The mute buttons do not appear until the call connects.
  - The voice glow turns on, but it follows sound levels, and there is no sound before the call connects.
  - The "Connecting…" caption on the Composer's edge is drawn only on web: `withEdge` adds `edge` only when `Platform.OS === 'web'` (`conversation/components/conversation-edge/conversation-edge-slot.tsx:21`). A phone screen reader still hears "Connecting…" from `ConversationAnnouncer`.
  - So on a phone, the whole connecting cue is a slight pulse on an X. That matches Milad's report that nothing shows it is loading.
- **Mute.** `setMicrophoneMuted` and `setSpeakerMuted` go to the connection, and `ConversationMuteStore` holds the result (`stores/conversation-mute-store.ts`). There is no haptic or sound.
- **End.** `actions.end(conversationId)` runs, then `connection.close()`. There is no haptic or sound.
- **Haptics installed.** `expo-haptics` is used in two places only: `impactAsync(Light)` when the drawer opens (`apps/universal-app/src/navigation/section-root.tsx:97`) and Android `Long_Press` on a context menu (`packages/kit/src/primitives/overlays/menu/context-menu.android.tsx:107`).
- **Sound installed.** `expo-audio` plays clips one at a time (`packages/kit/src/primitives/content/audio/one-clip.ts`). The only bundled audio file is `mocks/media/chime.mp3`, which is test media. The Settings speaker test synthesises its two-note chime in the browser (`stores/browser-device-sound.ts:65`).

## 4. Recommendation

### Haptics

| Moment | iOS (`expo-haptics`) | Android (`performAndroidHapticsAsync`) | Why |
|---|---|---|---|
| Press Start | `impactAsync(Light)` | `Virtual_Key` | The press itself; the microphone is not open yet, so iOS plays it |
| Call connected | `notificationAsync(Success)` | `Confirm` | "An action has completed" is exactly what the HIG and Android define these for. It tells the person they can talk without looking |
| Mute | `impactAsync(Rigid)` | `Toggle_Off` | A crisp toggle. Android has a true off constant |
| Unmute | `impactAsync(Soft)` | `Toggle_On` | Different from mute, so the person can tell them apart by feel, as ChatGPT does with its separate on and off sounds |
| End (X) | `impactAsync(Medium)` | `Confirm` | Heavier than a toggle. `REJECT` means failure, so it is wrong here |
| Start failed / couldn't connect | `notificationAsync(Error)` | `Reject` | Failure, by its documented meaning |
| Interruption (person talks over the voice) | none | none | It happens often and needs no confirmation. The HIG warns against overuse and against disturbing the microphone |

- **iPhone call-time haptics need a native step.** Mute, unmute and End happen while recording, so they need `setAllowHapticsAndSystemSoundsDuringRecording(true)` set natively after WebRTC configures the session. That is a seam, not UI. Prove on a device that the haptic fires and that it does not reach the provider through the microphone.

### Sound

- **Use a short bundled file played with `expo-audio`, not a system sound.**
  - Expo cannot reach system sounds, and iOS mutes them during recording.
  - A bundled file is what ChatGPT does: its own WAV and OGG files, played per event.
  - A bundled file sounds the same on iOS and Android.
- **Scope.** Mute and unmute get a pair of sounds of about 100–200 ms: a soft falling tone for mute and a rising one for unmute. Optionally add one for connected and one for hang-up, as ChatGPT does.
- **Device checks.**
  - The sound plays in the Conversation's own Play and Record session, so it ignores the silence switch, as the HIG says. Decide whether that is acceptable or whether these sounds get their own setting.
  - Check that echo cancellation keeps the unmute tone out of what the provider hears. Playing the unmute tone just before the microphone opens avoids the question.
  - Never rely on sound alone. The haptic and the button's icon also carry the mute state.
- **Who makes the sound.** Sourcing or making the sound is a design task: a licensed or self-made file, checked into the app's assets.

### Where the connecting indicator could sit

Every option below is visible UI. None is designed. Per `docs/agents/paper.md`, the next step is a Paper board on three platforms in light and dark. Each option keeps the light off the Feed.

- **A. Spinning ring around End.** A ring around the X while the call connects, the way FaceTime and Phone show a call being placed. It sits where the person's thumb already is.
  - Cost: it replaces the breath on End, and `PendingBreath`'s comment says "a press is never answered by a ring". Choosing A reverses that rule.
- **B. "Connecting…" caption on the phone Composer.** Draw on the phone the `ConversationEdge` caption that web already shows. This is the least new UI: the copy, the announcer and the state already exist (`edge-status.ts`).
  - Cost: room above the Composer that the phone layout has kept clear.
- **C. The voice glow breathes while connecting.** The glow at the screen's bottom edge pulses slowly until connected, then follows the voice. This matches the "light near the Composer" rule, and the ChatGPT and Gemini orbs and edges move before the voice speaks.
  - Cost: it is subtler than B, and `VoiceGlow` needs a connecting input, which it lacks today (`voice-glow-props.ts`).

**My pick is C with the connected haptic.** The glow is already Argo's voice signal, and the Success haptic marks the moment the person can talk without them looking at the screen. B is the fallback if the glow alone is not clear enough on a real device.
