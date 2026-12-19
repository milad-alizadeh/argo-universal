#!/bin/bash
# Records the JDK's ahead-of-time cache for the Argo host from one launch, when the host's jars changed.
# Run after android-layout/argo/run.sh --compile, with the pair-local Run ready and the phone paired.
set -euo pipefail
cd "$(dirname "$0")/../.."
out=.local/android-argo
java="/Applications/Android Studio.app/Contents/jbr/Contents/Home/bin/java"
# The flags are part of the cache, so the launcher is an input too.
key=$({ shasum -a 256 "$out"/{host-classes,argo,splash,compose-classes,screens-classes,svg-classes}.jar android-layout/argo/run.sh .local/android-compose/classpath
  "$java" -version 2>&1; } | shasum -a 256 | cut -d' ' -f1)
if [[ -s "$out/argo.aot" && $(cat "$out/argo.aot.key" 2>/dev/null) == "$key" ]]; then exit; fi
rm -f "$out"/argo.aot{,.key,.new}
PROBE_AOT=record node android-layout/argo/launch-cache.mts
mv "$out/argo.aot.new" "$out/argo.aot"
echo "$key" > "$out/argo.aot.key"
