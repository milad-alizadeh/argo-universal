#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
: "${1:?Pass the ios-prototype Run port, with a fresh pair-appearance Run ready}"
test -x .local/ios-layout/composite || { echo 'Build the shared Swift compositor first' >&2; exit 1; }
if [[ ! -s .local/owner.cjs ]]; then node network-build.mjs; fi
bash ios-input/build.sh
trace=$(mktemp .local/ios-input/driver.XXXXXXXX)
PROBE_APPEARANCE_RUN=1 node ios-input/drive.mts "$1" | tee "$trace"
node ios-input/review.mts "$(head -1 "$trace")"
