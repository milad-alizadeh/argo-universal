"""Drives one app on the iOS host: start it, list its controls, tap, type, take a picture."""

import fnmatch
import json
import os
import subprocess
import time

from run import environment, out


width, height = 402, 874


def on_screen(control):
    x, y, wide, high = control["box"]
    return wide > 0 and high > 0 and x < width and y < height and x + wide > 0 and y + high > 0


class Phone:
    def __init__(self, app, home, link=None):
        env = environment()
        old = env["HOME"]
        env = {key: value.replace(old, home) for key, value in env.items()}
        for name in ("tmp", "Documents", "Library/Caches", "Library/Application Support"):
            os.makedirs(os.path.join(home, name), exist_ok=True)
        env["DYLD_INSERT_LIBRARIES"] = os.path.abspath(os.path.join(out, "libPhone.dylib"))
        if link:
            env["PHONE_LINK"] = link
        self.scratch = os.path.join(home, "tmp", "settle")
        self.log = open(os.path.join(home, "log.txt"), "w")
        pipe = subprocess.PIPE
        self.process = subprocess.Popen(
            [app], env=env, cwd=home, stdin=pipe, stdout=pipe, stderr=self.log, text=True
        )
        self.read()

    def read(self):
        while True:
            line = self.process.stdout.readline()
            if not line:
                raise RuntimeError(f"app ended with {self.process.wait()}")
            if line.startswith("{"):
                return json.loads(line)

    def ask(self, **order):
        self.process.stdin.write(json.dumps(order) + "\n")
        self.process.stdin.flush()
        return self.read()

    def controls(self):
        return self.ask(controls=True)["controls"]

    def find(self, name, seconds=20):
        """The frontmost control whose id or label is the name. A * stands for any text."""
        end = time.time() + seconds
        while time.time() < end:
            for control in reversed(self.controls()):
                names = (control["id"], control["label"])
                if any(fnmatch.fnmatchcase(text, name) for text in names) and on_screen(control):
                    return control
            time.sleep(0.1)
        raise LookupError(name)

    def tap(self, name, seconds=20, hold=0.06):
        """Presses the middle of a control, once it has stopped moving."""
        self.find(name, seconds)
        self.settle(self.scratch)
        x, y, width, height = self.find(name, seconds)["box"]
        return self.ask(**{"from": [x + width / 2, y + height / 2]}, seconds=hold)

    def settle(self, path, seconds=5):
        """Waits until the screen stands still: nothing animates and three archives match."""
        end, last, same = time.time() + seconds, None, 0
        while True:
            answer = self.ask(layers=path)
            now = []
            for name in answer["layers"]:
                with open(name, "rb") as file:
                    now.append(file.read())
            same = same + 1 if now == last and not answer["moving"] else 0
            if same == 2 or time.time() > end:
                return answer["layers"]
            last = now
            time.sleep(0.1)

    def picture(self, path, settle=True):
        layers = self.settle(path) if settle else self.ask(layers=path)["layers"]
        command = [os.path.join(out, "composite"), path, *layers]
        subprocess.run(command, check=True, stderr=subprocess.DEVNULL)

    def close(self):
        self.process.stdin.close()
        self.process.wait(timeout=20)
