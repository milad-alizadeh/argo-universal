#!/bin/bash
# Measured API 37 reference display, 786 x 1704 with keyboard top at y=1098.
set -euo pipefail
cd "$(dirname "$0")/.."
export PROBE_IME_PX=606
exec bash android-state/argo-compose-pair.sh
