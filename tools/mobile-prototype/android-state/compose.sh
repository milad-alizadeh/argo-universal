#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
bash android-layout/compose/build.sh
exec python3 android-state/compose.py
