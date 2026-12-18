#!/bin/bash
# Local RN modules only. No APK or emulator.
set -euo pipefail
cd "$(dirname "$0")/.."
# Arena at its pinned revision, not the live checkout.
source android-state/arena-pin.sh
bash android-state/build.sh
for app in argo arena; do
  route=$(printf 'system dark\noverride light\noverride auto\noverride unspecified\n' | bash android-state/run.sh "$app")
  if [[ $app == argo ]]; then
    expected=$'dark true\nlight true\ndark true\ndark false'
  else
    expected=$'dark true\nlight true\nlight false\ndark true'
  fi
  printf '%s\n%s\n' "$app" "$route"
  [[ "$route" == "$expected" ]] || exit 1
done
export PROBE_ANDROID_STATE=1
exec bash pin.sh python3 benchmarks/shared-style.py
