#!/bin/bash
# Generate the Activity source and the app resources only from the pinned development config and installed template.
set -euo pipefail
cd "$(dirname "$0")/../.."
root=$(cd ../.. && pwd)
pin=1dd85ba48ed250626aad988ad9d94e4f1f8be156
app=apps/universal-app
out="$PWD/.local/android-argo"
mkdir -p "$out"
git -C "$root" diff --quiet "$pin" -- pnpm-lock.yaml "$app/package.json"
template="$root/$app/node_modules/expo/template.tgz"
inputs=("$app"/{app.config.ts,app.json,package.json,plugins,assets/images})
key=$({ git -C "$root" ls-tree -r "$pin" -- "${inputs[@]}"; shasum -a 256 "$template" android-layout/argo/generate.sh; } | shasum -a 256 | cut -d' ' -f1)
if [[ -s "$out/$key/MainActivity.kt" ]]; then echo "$out/$key/MainActivity.kt"; exit; fi
dest=$(mktemp -d "$out/source.XXXXXXXX")
git -C "$root" archive "$pin" "${inputs[@]}" | tar -xf - -C "$dest"
ln -s "$root/$app/node_modules" "$dest/$app/node_modules"
cd "$dest/$app"
env -i PATH="$PATH" HOME="$dest" CI=1 APP_VARIANT=development EXPO_NO_TELEMETRY=1 EXPO_OFFLINE=1 EXPO_NO_DOTENV=1 EXPO_NO_GIT_STATUS=1 node node_modules/expo/bin/cli prebuild --platform android --template "$template" --no-install >&2
file=android/app/src/main/java/app/argo/dev/MainActivity.kt
grep -q '^package app.argo.dev' "$file"
mkdir -p "$out/$key"
cp "$file" "$out/$key/"
cp -R android/app/src/main/res "$out/$key/res"
echo "$out/$key/MainActivity.kt"
