#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
# Arena at its pinned revision, not the live checkout.
source android-state/arena-pin.sh
bash android-state/build.sh
for app in argo arena; do
  decisions=$(printf 'initial\naccepts 48 0\ntext 48 2 2 : :6869\naccepts 48 1\naccepts 48 2\naccepts 48 3\naccepts 50 0\n' | bash android-state/run.sh "$app")
  [[ $decisions == $'active\ntrue\ntopChange 48 2 2 2 :aGk=|topSelectionChange 48 2 2\nfalse\ntrue\ntrue\ntrue' ]]
  events=$(printf 'initial\ntext 48 2 2 : :6869\ntext 48 0 2 :6869 :6869\ntext 48 2 0 :6869 :6869\ntext 48 0 0 :6869 :\n' | bash android-state/run.sh "$app")
  [[ $events == $'active\ntopChange 48 2 2 2 :aGk=|topSelectionChange 48 2 2\ntopSelectionChange 48 0 2\nunchanged\ntopChange 48 0 0 4 :|topSelectionChange 48 0 0' ]]
done
export PROBE_ANDROID_STATE=1 PROBE_ANDROID_IME=1
exec bash pin.sh python3 android-state/text.py
