#!/bin/bash
set -euo pipefail

source_dir=$(cd "$(dirname "$0")" && pwd)
: "${ARGO_IOS_APP:?Set ARGO_IOS_APP to a Debug simulator build of Argo.app}"
: "${ARGO_IOS_SIMULATOR:?Set ARGO_IOS_SIMULATOR to the UDID of a dedicated simulator}"
: "${ARGO_METRO_URL:?Set ARGO_METRO_URL to the Expo Run URL}"
test -d "$ARGO_IOS_APP"

load=$(uptime)
printf '%s\n' "$load"
if ! awk '{ sub(/,$/, "", $(NF-2)); exit !($(NF-2) < 100) }' <<<"$load"; then
  exit 75
fi

# The source stays in the checkout. Xcode can recreate its project and build artifacts.
build_dir=${ARGO_LIGHTBOX_BUILD_DIR:-$(mktemp -d /tmp/argo-lightbox.XXXXXX)}
mkdir -p "$build_dir"
cp "$source_dir"/{LightboxSwipeTests.swift,project.rb} "$build_dir/"
ruby "$build_dir/project.rb"

device=$ARGO_IOS_SIMULATOR
recording_pid=
cleanup() {
  if [[ -n "$recording_pid" ]]; then
    kill -INT "$recording_pid" 2>/dev/null || true
    wait "$recording_pid" || true
  fi
  xcrun simctl shutdown "$device" >/dev/null 2>&1 || true
}
trap cleanup EXIT
xcrun simctl bootstatus "$device" -b
xcrun simctl install "$device" "$ARGO_IOS_APP"
xcrun simctl spawn "$device" defaults write dev.argo.app expo.devlauncher.hasGrantedNetworkPermission -bool YES
xcrun simctl spawn "$device" defaults write dev.argo.app EXDevMenuIsOnboardingFinished -bool YES
xcrun simctl launch "$device" dev.argo.app --initialUrl "$ARGO_METRO_URL"

# Deliver the URL after the development client and its Linking listener have started.
story_url='argo://storybook?STORYBOOK_STORY_ID=feed-feed--message-with-three-images'
sleep 15
xcrun simctl openurl "$device" "$story_url"
sleep 5
xcrun simctl openurl "$device" "$story_url"
sleep 5
xcrun simctl io "$device" screenshot "$build_dir/story-before-test.png"

if [[ -n "${ARGO_LIGHTBOX_RECORDING:-}" ]]; then
  xcrun simctl io "$device" recordVideo --codec=h264 "$ARGO_LIGHTBOX_RECORDING" &
  recording_pid=$!
fi

xcodebuild test -jobs 2 -project "$build_dir/LightboxProbe.xcodeproj" -scheme LightboxProbe \
  -destination "platform=iOS Simulator,id=$device" -parallel-testing-enabled NO \
  -derivedDataPath "$build_dir/build"
