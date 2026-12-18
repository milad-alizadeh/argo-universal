#!/bin/bash
# Pin the Activity peer that understands compose.rs's line protocol.
set -euo pipefail
cd "$(dirname "$0")/.."
base=8ea4a58ea:tools/mobile-prototype/android-layout/argo
out=.local/line-activity
mkdir -p "$out"
git show "$base/ArgoHost.java" > "$out/ArgoHost.java"
git show "$base/run.sh" | sed -e 's@android-layout/argo/ArgoHost.java@.local/line-activity/ArgoHost.java@g' \
  -e 's@android-layout/argo/run.sh@.local/line-activity/run.sh@g' \
  -e 's@out=.local/android-argo$@out=.local/line-activity@' > "$out/run.sh"
bash "$out/run.sh" --compile
