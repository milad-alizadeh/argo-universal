#!/bin/bash
set -eu
cd "$(dirname "$0")"
mkdir -p .local
src=../../apps/universal-app/modules/argo-conversation-levels
cat >.local/main.swift <<'SWIFT'
precondition(LevelCore.shouldOverrideToSpeaker(outputPortTypes:["Receiver"]))
precondition(!LevelCore.shouldOverrideToSpeaker(outputPortTypes:["USBAudio"]))
precondition(LevelCore.benchmarkLevels(speaking:true,time:0).output==0.5)
print("Swift receiver true, USB false, sample 0.5")
SWIFT
swiftc -module-cache-path "$PWD/.local/modules" "$src/ios/LevelCore.swift" .local/main.swift -o .local/levels
.local/levels
studio="/Applications/Android Studio.app/Contents"
export JAVA_HOME="$studio/jbr/Contents/Home"
cat >.local/Probe.kt <<'KT'
import expo.modules.argoconversationlevels.LevelCore
fun main() {
  check(LevelCore.shouldRouteToSpeaker(setOf(1)))
  check(!LevelCore.shouldRouteToSpeaker(setOf(22)))
  check(LevelCore.benchmarkLevels(true,0.0).output==0.5)
  println("Kotlin receiver true, USB headset false, sample 0.5")
}
KT
"$studio/plugins/Kotlin/kotlinc/bin/kotlinc" "$src/android/src/main/java/expo/modules/argoconversationlevels/LevelCore.kt" .local/Probe.kt -include-runtime -d .local/probe.jar
"$JAVA_HOME/bin/java" -jar .local/probe.jar
