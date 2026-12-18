#!/bin/bash
# Builds everything the Android host needs, in order. Each step skips itself when its inputs are
# unchanged. Then: node agent.mts, or node android-layout/pair.mts to pair with the test Server.
set -euo pipefail
cd "$(dirname "$0")/.."
rn=../../apps/universal-app/node_modules/react-native
# The pinned Argo sources and the app's network modules, bundled for Node.
bash pin.sh true
# React Native's own JS for keyboard, app state and Back, compiled for the bridge.
mkdir -p .local/lifecycle
node lifecycle/compile.mjs "$(cd "$rn" && pwd)" "$PWD/.local/lifecycle" ""
bash permissions/build.sh
bash android-state/build.sh
PROBE_COMPOSE=1 bash android-layout/argo/run.sh --compile
