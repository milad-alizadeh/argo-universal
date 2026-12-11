#!/usr/bin/env python3
"""Summarise the deduplicated app-window frame samples from one gfxinfo capture."""

import csv
import json
import math
import re
import subprocess
import sys
import time
from pathlib import Path

if len(sys.argv) == 4 and sys.argv[1] == "record":
    device, app = sys.argv[2:]
    adb = ["adb", "-s", device, "shell", "dumpsys", "gfxinfo", app]
    subprocess.run([*adb, "reset"], stdout=subprocess.DEVNULL, check=True)
    started = time.monotonic()

    for index in range(1, 31):
        time.sleep(max(0, started + index - time.monotonic()))
        print(f"==== {index} ====", flush=True)
        subprocess.run([*adb, "framestats"], check=True)

    print(f"# Last snapshot completed after {time.monotonic() - started:.3f}s")
    sys.exit()

if len(sys.argv) != 2:
    sys.exit("Usage: voice-glow-gfxinfo.py CAPTURE_DIR or record DEVICE APP_ID")

capture = Path(sys.argv[1])
if (capture / "DISCARD").exists():
    sys.exit("Capture failed its load gate.")

text = (capture / "frames.txt").read_text()
frames = {}
for dump in re.split(r"^==== \d+ ====\s*$", text, flags=re.M)[1:]:
    window = ""
    fields = []
    for line in dump.splitlines():
        line = line.strip()
        if line.startswith("Window:"):
            window = line.removeprefix("Window:").strip()
        if line.startswith("Flags,"):
            fields = next(csv.reader([line]))
        if window and fields and re.match(r"^\d+,", line):
            row = dict(zip(fields, next(csv.reader([line]))))
            if row.get("Flags") != "0" or not row.get("FrameCompleted"):
                continue
            start, end = int(row["IntendedVsync"]), int(row["FrameCompleted"])
            if 0 < start < end < 2**63 - 1:
                frames[window, start] = (end - start) / 1_000_000

ordered = sorted(frames.values())
last = re.split(r"^==== \d+ ====\s*$", text, flags=re.M)[-1]
counter = re.search(r"Total frames rendered:\s*(\d+)", last)
jank = re.search(r"^Janky frames:\s*(\d+)", last, re.M)
if counter is None or jank is None:
    sys.exit("Missing cumulative frame/jank counters in the final snapshot.")

result = {
    "frames_sampled": len(ordered),
    "frames_rendered": int(counter[1]),
    "janky_frames": int(jank[1]),
    "jank_percent": 100 * int(jank[1]) / int(counter[1]) if int(counter[1]) else None,
    "frame_ms": {
        f"p{p}": ordered[math.ceil(len(ordered) * p / 100) - 1] if ordered else None
        for p in (50, 95, 99)
    },
}
print(json.dumps(result, indent=2))
