"""Takes the same pictures on the Simulator that simulator.lease returned. Pass its UDID."""

import os
import subprocess
import sys
import time

from run import out

app = "local.phone.Reference"
pictures = os.path.join(out, "reference")


def simctl(*words):
    subprocess.run(["xcrun", "simctl", *words], check=True, stdout=subprocess.DEVNULL)


if __name__ == "__main__":
    device, scheme, kinds = sys.argv[1], sys.argv[2], sys.argv[3:]
    os.makedirs(pictures, exist_ok=True)
    simctl("install", device, os.path.join(out, "Reference.app"))
    for kind in kinds:
        dark = "YES" if scheme == "dark" else "NO"
        simctl("launch", "--terminate-running-process", device, app, "-kind", kind, "-dark", dark)
        time.sleep(4)
        picture = os.path.join(pictures, f"{kind}-{scheme}.png")
        simctl("io", device, "screenshot", "--type=png", picture)
    simctl("terminate", device, app)
    simctl("uninstall", device, app)
