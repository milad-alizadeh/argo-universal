#!/usr/bin/env bash
set -euo pipefail

device=${1:?Pass the leased iOS Simulator UDID}
case ${2:-word} in
  word) expected='Before' ;;
  range) expected='Before refere' ;;
  *) echo 'Pass word or range for the clipboard check' >&2; exit 2 ;;
esac

actual=$(xcrun simctl pbpaste "$device")
if [[ "$actual" != "$expected" ]]; then
  printf 'Expected %q on the clipboard, got %q\n' "$expected" "$actual" >&2
  exit 1
fi
printf 'Copied exactly %q\n' "$expected"
