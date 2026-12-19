#!/bin/bash
# Run a measurement against the same tracked app sources as the Apple checkout.
set -euo pipefail
cd "$(dirname "$0")"
pin=1dd85ba48ed250626aad988ad9d94e4f1f8be156
root=$(cd ../.. && pwd)
git -C "$root" diff --quiet "$pin" -- pnpm-lock.yaml packages/client/src/features/connection packages/contracts packages/db packages/channel e2e/owner.ts tooling/uniwind || {
  echo "Transport, dependency or style inputs differ from $pin" >&2
  exit 1
}
mkdir -p .local
# One snapshot per revision: nothing writes to it, so every run can share it.
dest="$PWD/.local/argo-$pin"
if [[ ! -d $dest ]]; then
  stage=$(mktemp -d "$PWD/.local/argo-stage.XXXXXXXX")
  git -C "$root" archive "$pin" apps/universal-app/{src,index.js,package.json} packages/{kit,client,contracts}/src packages/contracts/package.json apps/universal-app/global.css tooling/uniwind | tar -xf - -C "$stage"
  for dir in apps/universal-app packages/{kit,client,contracts}; do
    ln -s "$root/$dir/node_modules" "$stage/$dir/node_modules"
  done
  echo "$pin" > "$stage/revision"
  chmod -R a-w "$stage"/*
  mv "$stage" "$dest"
fi
echo "Argo $pin from $dest" >&2
node network-build.mjs
export PROBE_SOURCE="$dest"
exec "$@"
