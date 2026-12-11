# Native channel tests

The channel's record path on a phone (decrypt, WebSocket upgrade and frames) is native code in `apps/universal-app/modules/argo-channel`. Its cores have no Expo in them, so they run on their own against vectors the JavaScript side makes from the Server's cipher.

- **The vectors** are `modules/argo-channel/fixtures/channel-vectors.json`. `packages/client/src/features/connection/api/channel/native-channel-vectors.integration.test.ts` fails when the file differs from what the Server's cipher makes; regenerate with `UPDATE_NATIVE_FIXTURE=1 pnpm exec vitest run <that file>`.
- **iOS** (`ios/ChannelCore.swift`): `swift test` in `modules/argo-channel/swift-tests`. The package links the core in; it needs Xcode, not a simulator.
- **Android** (`android/.../ChannelCore.kt`): `ChannelCoreTest.kt` is a JUnit test on the JVM. Run it from a prebuilt Android project with `./gradlew :argo-channel:testDebugUnitTest`. It has not run in CI or on the machines that wrote it.

The sockets (`ChannelSocket.swift`, `ArgoChannelModule.*`) are not covered; they need a device.

## Conversation levels

On a phone, a native timer in `apps/universal-app/modules/argo-conversation-levels` reads the peer connection's stats. VoiceGlow reads the latest sample in the native renderer. The Session row's waveform reads the same samples through a worklet on the UI runtime.

- **The vectors** are `fixtures/level-vectors.json`: stats reports and the levels each holds, written by hand and read by both cores.
- **iOS** (`ios/LevelCore.swift`): `swift test` in `modules/argo-conversation-levels/swift-tests`.
- **Android** (`android/.../LevelCore.kt`): `LevelCoreTest.kt` runs on the JVM. From a prebuilt Android project, `./gradlew :argo-conversation-levels:testDebugUnitTest`.
- **The modules** (`ArgoConversationLevelsModule.swift`, `PeerStats.m`, `ArgoConversationLevelsModule.kt`) are not covered; they need a build.
- **The peer connection is react-native-webrtc's.** iOS reads it through `WebRTCModule.h`. Android has no public way in, so `patches/react-native-webrtc@155.0.1.patch` adds `withPeerConnection`; redo the patch when the version changes.

### A call on a simulator or emulator

No Server here answers a real WebRTC call, and neither device has usable audio hardware, so a proof build needs stand-ins. #2790 has the files that did it.

- **The far end** is a headless Chrome that answers the App's offer and sends a WAV as its microphone: `--use-fake-device-for-media-stream --use-file-for-fake-audio-capture=<wav>`. Add `--allow-loopback-in-peer-connection`, and for the emulator rewrite `127.0.0.1` in the answer's candidates to `10.0.2.2`, or no audio flows and every level reads zero.
- **iOS simulator.** The App aborts about ten seconds after the answer on this Mac: WebRTC's voice-processing audio unit deadlocks (`AURemoteIO::Initialize`, "RPC timeout" in the crash report). Give a throwaway build a hardware-free `RTCAudioDevice` on `WebRTCModuleOptions.sharedInstance.audioDevice`.
- **Android emulator.** Booted with `-no-audio` it plays the voice into nothing and records silence, so the voice's level is live and the microphone's reads zero.
- **Open a development build with no tap.** iOS: `xcrun simctl spawn <udid> defaults write dev.argo.app expo.devlauncher.hasGrantedNetworkPermission -bool YES`, then `xcrun simctl launch <udid> dev.argo.app --initialUrl http://127.0.0.1:<Metro port>`; `simctl openurl` raises an "Open in Argo?" sheet instead. Android: `adb reverse tcp:<port> tcp:<port>`, then `adb shell am start -a android.intent.action.VIEW -d "argo://expo-development-client/?url=http%3A%2F%2F127.0.0.1%3A<port>" dev.argo.app`.
- **The dev menu covers the first launch** on both: close it before recording the screen.
- **Metro writes `apps/universal-app/.expo/types`**, which fails the App's type check. Delete it before `pnpm verify`.

## Grok voice PCM

On an iPhone, `apps/universal-app/modules/argo-pcm-voice` captures the microphone and plays the voice as PCM16 for Grok voice. Android has no module yet, so it cannot carry Grok voice.

- **The vectors** are `fixtures/pcm-vectors.json`, written by the browser's encoder. `packages/client/src/features/conversation/stores/native-pcm-vectors.integration.test.ts` fails when the file differs from what `pcm-audio.ts` makes; regenerate with `UPDATE_NATIVE_FIXTURE=1 pnpm exec vitest run <that file>`.
- **iOS** (`ios/PcmCore.swift`): `swift test` in `modules/argo-pcm-voice/swift-tests`.
- **The engine and module** (`PcmVoiceEngine.swift`, `ArgoPcmVoiceModule.swift`) are not covered; they need a device with a microphone.
