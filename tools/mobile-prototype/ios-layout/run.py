"""Runs the iOS host on the installed iOS runtime. No simulator device is used or booted."""

import glob
import json
import os
import subprocess
import sys

here = os.path.dirname(os.path.abspath(__file__))
out = os.path.join(here, "..", ".local", "ios-layout")


def runtime():
    listed = subprocess.check_output(["xcrun", "simctl", "list", "runtimes", "-j"])
    for item in json.loads(listed)["runtimes"]:
        if item["identifier"].endswith(".iOS-27-2") and item["isAvailable"]:
            return item["runtimeRoot"]
    raise SystemExit("iOS 27.2 runtime is not installed")


def environment():
    root = runtime()
    home = os.path.abspath(os.path.join(out, "home"))
    for name in ("Library/Caches", "tmp"):
        os.makedirs(os.path.join(home, name), exist_ok=True)
    device = "/Library/Developer/CoreSimulator/Profiles/DeviceTypes/iPhone 18 Pro.simdevicetype"
    return {
        "DYLD_ROOT_PATH": root,
        "SIMULATOR_ROOT": root,
        "IPHONE_SIMULATOR_ROOT": root,
        "SIMULATOR_RUNTIME_VERSION": "27.2",
        "SIMULATOR_MODEL_IDENTIFIER": "iPhone19,2",
        "SIMULATOR_CAPABILITIES": device + "/Contents/Resources/capabilities.plist",
        "SIMULATOR_SHARED_RESOURCES_DIRECTORY": home,
        "HOME": home,
        "CFFIXED_USER_HOME": home,
        "TMPDIR": home + "/tmp",
    }


def draw(kind, scheme, picture, env):
    layers = picture + ".caar"
    host = os.path.join(out, "Phone.app", "Phone")
    for old in glob.glob(layers + ".over*"):
        os.remove(old)
    subprocess.run([host, kind, scheme, layers], env=env, check=True, timeout=60)
    over = sorted(glob.glob(layers + ".over*"))
    command = [os.path.join(out, "composite"), picture, layers, *over, layers + ".bars"]
    subprocess.run(command, check=True, timeout=30)


if __name__ == "__main__":
    scheme, kinds = sys.argv[1], sys.argv[2:]
    env = environment()
    for kind in kinds:
        try:
            draw(kind, scheme, os.path.join(out, f"{kind}-{scheme}.png"), env)
        except subprocess.SubprocessError as error:
            print(kind, "failed", str(error)[-60:])
