#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
export PROBE_LAYOUTLIB=1 PROBE_ANDROID_NAVIGATION=1 PROBE_DIALOG=1
exec bash text.sh
