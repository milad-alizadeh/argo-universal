#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
bash ios-argo/build.sh
for scheme in light dark; do
  bash pin.sh python3 ios-argo/check.py --menu "--$scheme"
done
