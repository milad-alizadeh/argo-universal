#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
# Arena at its pinned revision, not the live checkout.
source android-state/arena-pin.sh
bash android-state/build.sh
for app in argo arena; do
  keys=$(printf 'initial\nmodal 98 back\nmodal 98 dispatcher\nmodal 104 escape\n' | bash android-state/run.sh "$app")
  [[ $keys == $'active\ntopRequestClose 1 98\ntopRequestClose 1 98\ntopRequestClose 1 104' ]]
  printf 'initial\nime 280\nime 280\nime 310\nime 0\nime 0\n' | bash android-state/run.sh "$app" | python3 -c '
import json,sys
assert sys.stdin.readline().strip()=="active"
batches=[json.loads(line) for line in sys.stdin]
assert len(batches)==5 and batches[1]==batches[4]==[]
events=[event for batch in batches for event in batch]
assert [name for name,payload in events]==["keyboardDidShow","keyboardDidShow","keyboardDidHide"]
assert [(p["endCoordinates"]["screenY"],p["endCoordinates"]["height"]) for name,p in events]==[(456,280),(426,310),(760,0)]
'
done
export PROBE_ANDROID_STATE=1 PROBE_ANDROID_IME=1
exec python3 benchmarks/android-ime.py
