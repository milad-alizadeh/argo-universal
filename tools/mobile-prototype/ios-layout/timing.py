"""Times one launch of an app on the host, phase by phase, and records the Mac's load with it.

Arguments: the app's executable, a home folder, the control that shows the first screen, and
optionally a link to open the app with. Refuses to measure when the one-minute load is over 15.
"""

import json
import os
import re
import subprocess
import sys
import time

from phone import Phone, on_screen

limit = 15


def footprint(process):
    """The process's memory footprint in MiB, as macOS accounts it."""
    report = subprocess.run(["footprint", str(process)], capture_output=True, text=True).stdout
    found = re.search(r"Footprint: ([\d.]+) (KB|MB|GB)", report)
    scale = {"KB": 1 / 1024, "MB": 1, "GB": 1024}
    return round(float(found.group(1)) * scale[found.group(2)]) if found else None


def measure(app, home, first, link=None):
    load = os.getloadavg()[0]
    if load > limit:
        return {"skipped": f"load {load:.1f} is over {limit}"}
    began = time.time()
    phone = Phone(app, home, link)
    try:
        ready = time.time()
        while not any(on_screen(control) for control in phone.controls()):
            time.sleep(0.05)
        drawn = time.time()
        phone.find(first, 120)
        shown = time.time()
        phone.settle(phone.scratch)
        still = time.time()
        phone.picture(os.path.join(home, "tmp", "first.png"), settle=False)
        pictured = time.time()
        return {
            "load before": round(load, 1),
            "load after": round(os.getloadavg()[0], 1),
            "process ready s": round(ready - began, 2),
            "first control s": round(drawn - began, 2),
            "first screen s": round(shown - began, 2),
            "still s": round(still - began, 2),
            "picture s": round(pictured - still, 2),
            "footprint MiB": footprint(phone.process.pid),
        }
    finally:
        phone.close()


if __name__ == "__main__":
    print(json.dumps(measure(*sys.argv[1:5])), flush=True)
