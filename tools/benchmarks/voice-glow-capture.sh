#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 6 || ! $3 =~ ^(resting|silent|speaking)$ ]]; then
  echo "Usage: bash $0 ios|android DEVICE resting|silent|speaking APP_ID ANDROID_ACTIVITY_OR_DASH NEW_OUTPUT_DIR" >&2
  exit 2
fi

platform=$1 device=$2 state=$3 app=$4 entry=$5 out=$6
trace=${ARGO_VOICE_GLOW_TRACE:-frames}
if [[ ! $trace =~ ^(frames|threads|cold)$ ]]; then
  echo "ARGO_VOICE_GLOW_TRACE must be frames, threads or cold" >&2
  exit 2
fi
if [[ $trace == cold && $state == resting ]]; then
  echo "Cold mount requires Silent or Speaking" >&2
  exit 2
fi
mkdir "$out"
trap 'touch "$out/DISCARD"' ERR

warmup=12
if [[ $trace == cold ]]; then warmup=3; fi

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

sample_simulator_process() {
  {
    python3 -c 'import time; print(time.monotonic_ns())'
    ps -p "$1" -o time=,rss=
  } > "$out/process-$2.txt" || true
}

check_load before
case "$platform" in
  ios)
    xcrun simctl terminate "$device" "$app" 2>/dev/null || true
    launch=(-ArgoVoiceGlowBenchmark "$state")
    instrument=()
    if [[ $trace == cold ]]; then
      launch+=(-ArgoVoiceGlowColdMount)
      instrument=(--instrument 'Points of Interest')
    fi
    xcrun simctl launch "$device" "$app" "${launch[@]}" | tee "$out/launch.txt"
    pid=$(awk -F ': ' 'NF == 2 { print $2 }' "$out/launch.txt")
    if [[ ! $pid =~ ^[0-9]+$ ]]; then
      echo "Could not identify the launched Simulator process" >&2
      exit 1
    fi
    sleep "$warmup"
    target=(--attach "$pid")
    if [[ ${ARGO_VOICE_GLOW_IOS_ALL_PROCESSES:-0} == 1 ]]; then
      target=(--all-processes)
    fi
    template='Animation Hitches'
    if [[ $trace == threads || $trace == cold ]]; then template='Time Profiler'; fi
    sample_simulator_process "$pid" before
    xcrun xctrace record --device "$device" --template "$template" \
      ${instrument[@]+"${instrument[@]}"} "${target[@]}" --time-limit 30s --output "$out/$trace.trace"
    sample_simulator_process "$pid" after
    ;;
  android)
    adb_device=(adb -s "$device")
    launch=(--es ArgoVoiceGlowBenchmark "$state")
    if [[ $trace == cold ]]; then launch+=(--ez ArgoVoiceGlowColdMount true); fi
    for attempt in 1 2 3; do
      "${adb_device[@]}" shell am force-stop "$app"
      sleep 1
      "${adb_device[@]}" shell am start -W -n "$app/$entry" "${launch[@]}" > "$out/launch.txt"
      if grep -q '^LaunchState: COLD' "$out/launch.txt"; then break; fi
      cat "$out/launch.txt" >> "$out/rejected-launches.txt"
    done
    if ! grep -q '^LaunchState: COLD' "$out/launch.txt"; then
      touch "$out/DISCARD"
      echo "Unable to verify an Android cold process launch" >&2
      exit 1
    fi
    sleep "$warmup"
    script_dir=$(cd "$(dirname "$0")" && pwd)
    if [[ $trace == threads || $trace == cold ]]; then
      pid=$("${adb_device[@]}" shell pidof -s "$app" | tr -d '\r')
      "${adb_device[@]}" shell ps -T -p "$pid" -o PID,TID,NAME > "$out/thread-names.txt"
      sed "s/@APP_ID@/$app/g" "$script_dir/voice-glow-threads.pbtxt" |
        "${adb_device[@]}" shell -T perfetto --txt -c - -o - > "$out/$trace.perfetto-trace"
      test -s "$out/$trace.perfetto-trace"
    else
      python3 "$script_dir/voice-glow-gfxinfo.py" record "$device" "$app" > "$out/frames.txt"
    fi
    "${adb_device[@]}" shell dumpsys meminfo "$app" > "$out/memory.txt"
    ;;
  *) echo "Unknown platform: $platform" >&2; exit 2 ;;
esac
check_load after
