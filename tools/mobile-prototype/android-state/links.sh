#!/bin/bash
# No APK or external intent dispatch.
set -euo pipefail
cd "$(dirname "$0")/.."
# Arena at its pinned revision, not the live checkout.
source android-state/arena-pin.sh
bash android-state/build.sh
for app in argo arena; do
  for mode in view main ignored; do
    expected=null
    if [[ $mode == view ]]; then expected=argo:///settings/composer; fi
    actual=$(printf 'launch %s\ninitial\nbackground\nforeground\nnewIntent\n' "$mode" | bash android-state/run.sh "$app")
    [[ $actual == "$expected"$'\nactive\nblur background\nactive focus\nargo:///settings/composer' ]]
  done
done
export PROBE_ANDROID_STATE=1
exec bash pin.sh python3 benchmarks/links.py
