#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 6 || ! $3 =~ ^(resting|silent|speaking)$ ]]; then
  echo "Usage: bash $0 ios|android DEVICE resting|silent|speaking APP_ID ACTIVITY_OR_EXECUTABLE NEW_OUTPUT_DIR" >&2
  exit 2
fi

platform=$1 device=$2 state=$3 app=$4 entry=$5 out=$6
trace=${ARGO_VOICE_GLOW_TRACE:-frames}
if [[ ! $trace =~ ^(frames|threads)$ ]]; then
  echo "ARGO_VOICE_GLOW_TRACE must be frames or threads" >&2
  exit 2
fi
mkdir "$out"

check_load() {
  uptime | tee "$out/uptime-$1.txt" | awk -F 'load averages?: ' '
    NF == 2 {
      gsub(/,/, " ", $2)
      split($2, loads, /[[:space:]]+/)
      if (loads[1] ~ /^[0-9.]+$/ && loads[2] ~ /^[0-9.]+$/ && loads[3] ~ /^[0-9.]+$/ &&
          loads[1] < 40 && loads[2] < 40 && loads[3] < 40) ok = 1
    }
    END { exit !ok }
  ' || { touch "$out/DISCARD"; echo "Host load exceeds capture limit or could not be read" >&2; return 1; }
}

check_load before
case "$platform" in
  ios)
    xcrun simctl terminate "$device" "$app" 2>/dev/null || true
    xcrun simctl launch "$device" "$app" -ArgoVoiceGlowBenchmark "$state" | tee "$out/launch.txt"
    sleep 5
    template='Animation Hitches'
    if [[ $trace == threads ]]; then template='Time Profiler'; fi
    xcrun xctrace record --device "$device" --template "$template" \
      --attach "$entry" --time-limit 30s --output "$out/$trace.trace"
    pid=$(awk -F ': ' 'NF == 2 { print $2 }' "$out/launch.txt")
    if [[ $pid =~ ^[0-9]+$ ]]; then
      ps -p "$pid" -o rss= > "$out/rss-kib.txt" || true
    fi
    ;;
  android)
    adb_device=(adb -s "$device")
    "${adb_device[@]}" shell am force-stop "$app"
    "${adb_device[@]}" shell am start -W -n "$app/$entry" --es ArgoVoiceGlowBenchmark "$state" > "$out/launch.txt"
    sleep 5
    if [[ $trace == threads ]]; then
      script_dir=$(cd "$(dirname "$0")" && pwd)
      "${adb_device[@]}" exec-out perfetto --txt -c - -o - \
        < "$script_dir/voice-glow-threads.pbtxt" > "$out/threads.perfetto-trace"
    else
      "${adb_device[@]}" shell dumpsys gfxinfo "$app" reset > "$out/reset.txt"
      "${adb_device[@]}" shell "for i in \$(seq 1 30); do
        sleep 1
        echo ==== \$i ====
        dumpsys gfxinfo '$app' framestats
      done" > "$out/frames.txt"
    fi
    "${adb_device[@]}" shell dumpsys meminfo "$app" > "$out/memory.txt"
    ;;
  *) echo "Unknown platform: $platform" >&2; exit 2 ;;
esac
check_load after
