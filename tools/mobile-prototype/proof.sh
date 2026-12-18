#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p .local
python3 bench.py
python3 drive.py | tee .local/results.log | tail -3
for flow in flow camera;do
  bash run.sh --agent < "$flow.jsonl" | tee ".local/$flow.jsonl"
  python3 -c 'import json,sys; assert all(not r.get("error") and not r.get("errors") for r in map(json.loads,open(sys.argv[1])))' ".local/$flow.jsonl"
  cp .local/agent.png ".local/$flow.png"
done
bash levels.sh
python3 toggle.py
bash compose.sh --build
python3 toggle.py --compose
python3 glass.py
python3 motion.py
if [[ -f .local/ios-night.png ]];then python3 compare.py;fi
