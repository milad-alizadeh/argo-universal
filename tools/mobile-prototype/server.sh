#!/bin/bash
set -eu
umask 077
dir="$PWD/tools/mobile-prototype/.local"
mkdir -p "$dir"
# The appearance audit needs a new owner with no other pending phones.
if [[ ${1:-} == --appearance ]]; then
  home=$(mktemp -d "$dir/server.appearance.XXXXXXXX")
  marker="$dir/appearance-server-path"
else
  home="$dir/server.home"
  marker="$dir/server-path"
fi
mkdir -p "$home/shipped-plugins" "$home/project"
echo '{"outcome":"success","released":true}' >"$home/install.json"
echo '{"version":"1.0.0","extensions":[],"agents":[]}' >"$home/registry.json"
printf '%s\n' "$home" >"$marker"
printf '%s\n' "$PORT" >"$home/port"
cd apps/server
exec env -i HOME="$home" ARGO_HOME="$home" ARGO_USER_DATA_DIRECTORY="$home/user" \
  ARGO_PROJECT_PATH="$home/project" ARGO_SERVER_PORT="$PORT" ARGO_E2E_NO_PROJECTS=1 \
  ARGO_E2E_REGISTRY_PATH="$home/registry.json" ARGO_E2E_INSTALLATION_PATH="$home/install.json" \
  PATH="/usr/bin:/bin" "$(command -v node)" --import tsx mocks/e2e-engine.ts
