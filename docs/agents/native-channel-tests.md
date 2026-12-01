# Native channel tests

The channel's record path on a phone (decrypt, WebSocket upgrade and frames) is native code in `apps/universal-app/modules/argo-channel`. Its cores have no Expo in them, so they run on their own against vectors the JavaScript side makes from the Server's cipher.

- **The vectors** are `modules/argo-channel/fixtures/channel-vectors.json`. `packages/client/src/features/connection/api/channel/native-channel-vectors.integration.test.ts` fails when the file differs from what the Server's cipher makes; regenerate with `UPDATE_NATIVE_FIXTURE=1 pnpm exec vitest run <that file>`.
- **iOS** (`ios/ChannelCore.swift`): `swift test` in `modules/argo-channel/swift-tests`. The package links the core in; it needs Xcode, not a simulator.
- **Android** (`android/.../ChannelCore.kt`): `ChannelCoreTest.kt` is a JUnit test on the JVM. Run it from a prebuilt Android project with `./gradlew :argo-channel:testDebugUnitTest`. It has not run in CI or on the machines that wrote it.

The sockets (`ChannelSocket.swift`, `ArgoChannelModule.*`) are not covered; they need a device.

## Conversation levels

On a phone the Conversation Band's levels are native code in `apps/universal-app/modules/argo-conversation-levels`: a native timer reads the peer connection's stats and calls a worklet on the UI runtime, so the JavaScript thread takes no part.

- **The core** (`ios/LevelCore.swift`): `swift test` in `modules/argo-conversation-levels/swift-tests`, against `fixtures/level-vectors.json`. It covers picking the two levels out of a report and the poll's one-read-at-a-time and stop rules.
- **The module** (`ArgoConversationLevelsModule.swift`, `PeerStats.m`) is not covered; it needs a build. iOS only: Android has no module yet, so its Band rests.
- **A call on a simulator** aborts the App about ten seconds after the answer on this Mac: WebRTC's voice-processing audio unit deadlocks (`AURemoteIO::Initialize`, "RPC timeout" in the crash report). To run one, give a throwaway build a hardware-free `RTCAudioDevice` on `WebRTCModuleOptions.sharedInstance.audioDevice`, and answer the App's offer from a headless Chrome started with `--use-fake-device-for-media-stream --use-file-for-fake-audio-capture=<wav>`. #2790 has the files that did it.
- **Open a development build with no tap**: `xcrun simctl spawn <udid> defaults write dev.argo.app expo.devlauncher.hasGrantedNetworkPermission -bool YES`, then `xcrun simctl launch <udid> dev.argo.app --initialUrl http://127.0.0.1:<Metro port>`. `simctl openurl` raises an "Open in Argo?" sheet instead.
