#!/bin/sh
# Records one App window, or shrinks a clip, into a small H.264 MP4 for a PR body.
# Uses only macOS's screencapture and avconvert. See docs/agents/storybook.md, Screen recordings for a PR.
#
#   tools/pr-clip.sh windows <pid>                     list the on-screen windows of a process
#   tools/pr-clip.sh record <pid> <out.mp4> <seconds>  record that process's window, then compress
#   tools/pr-clip.sh compress <in.mov|mp4> <out.mp4>   compress a Simulator or Emulator clip
set -eu

# Fits the clip in 960x540 at 30 fps, about 1 Mbps: a minute of a desktop window is a few MB and its text stays readable.
preset=PresetAppleM4VAppleTV

windows() {
  osascript -l JavaScript - "$1" <<'EOF'
ObjC.import('CoreGraphics');
function run(argv) {
  const all = ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo($.kCGWindowListOptionOnScreenOnly | $.kCGWindowListExcludeDesktopElements, 0)));
  return all
    .filter((w) => w.kCGWindowLayer === 0 && w.kCGWindowOwnerPID === Number(argv[0]))
    .map((w) => [w.kCGWindowNumber, w.kCGWindowBounds.Width + 'x' + w.kCGWindowBounds.Height, w.kCGWindowOwnerName].join('\t'))
    .join('\n');
}
EOF
}

compress() {
  # The M4V presets only write a .m4v name; the file is an H.264 MP4 either way.
  avconvert --preset "$preset" --source "$1" --output "${2%.*}.m4v" --replace >/dev/null
  mv "${2%.*}.m4v" "$2"
  ls -lh "$2" | awk '{ print $5, $9 }'
}

case ${1:-} in
  windows) windows "$2" ;;
  record)
    pid=$2 out=$3 seconds=$4
    found=$(windows "$pid")
    if [ "$(printf '%s\n' "$found" | grep -c .)" -ne 1 ]; then
      echo "Process $pid needs exactly one on-screen window; found:" >&2
      printf '%s\n' "$found" >&2
      exit 1
    fi
    raw=$(mktemp -d)/raw.mov
    trap 'rm -rf "$(dirname "$raw")"' EXIT
    # -l records only this window, even when another window covers it; -o drops the shadow, -x the sound.
    screencapture -x -o -v -V"$seconds" -l"$(printf '%s' "$found" | cut -f1)" "$raw"
    compress "$raw" "$out"
    ;;
  compress) compress "$2" "$3" ;;
  *)
    sed -n '5,7p' "$0" | sed 's/^# //' >&2
    exit 2
    ;;
esac
