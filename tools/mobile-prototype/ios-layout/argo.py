"""Walks Argo's real iOS build through its own menus, alert and sheet, by touch, and saves a
picture of each. Needs the pair-local Run, the ios-prototype Run and a paired home (README).

Arguments: the app, its home, the dev server's port, the folder for the pictures.
"""

import json
import os
import subprocess
import sys

here = os.path.dirname(os.path.abspath(__file__))
outside = [201, 780]
# What to do, to what, the control that shows the next screen has come, and the picture's name.
steps = [
    ("wait", "Filter Sessions", "Search Sessions", "sessions"),
    ("tap", "Filter Sessions", "One list", "filter-menu"),
    ("at", outside, "Open navigation", None),
    ("tap", "Open navigation", "Scheduled", "drawer"),
    ("tap", "Settings", "Agent access", "settings"),
    ("drag", [700, 300], "Appearance,*", None),
    ("tap", "Appearance,*", "System", "appearance-menu"),
    ("at", outside, "Appearance,*", None),
    ("drag", [300, 760], "Agent access", None),
    ("tap", "Servers,*", "Add a Server", "servers"),
    ("tap", "Connected", "Unpair", "server"),
    ("tap", "Unpair", "Cancel", "unpair-alert"),
    ("tap", "Cancel", "Unpair", None),
    ("tap", "Back", "Add a Server", None),
    ("tap", "Back", "Agent access", None),
    ("tap", "Open navigation", "Scheduled", None),
    ("tap", "Sessions", "Filter Sessions", None),
    ("tap", "New Session", "Attach", "new-session"),
    ("tap", "Attach", "Camera", "attach-sheet"),
]


def request(kind, target):
    if kind == "at":
        return {"op": "tap", "at": target}
    if kind == "drag":
        return {"op": "drag", "from": [201, target[0]], "to": [201, target[1]]}
    return {"op": kind, "name": target, "timeout": 200 if kind == "wait" else 30}


def main(app, home, port, pictures):
    os.makedirs(pictures, exist_ok=True)
    link = f"exp+argo://expo-development-client/?url=http%3A%2F%2Flocalhost%3A{port}"
    agent = subprocess.Popen([sys.executable, os.path.join(here, "agent.py")], cwd=here, text=True,
                             stdin=subprocess.PIPE, stdout=subprocess.PIPE)

    def ask(order):
        agent.stdin.write(json.dumps(order) + "\n")
        agent.stdin.flush()
        answer = json.loads(agent.stdout.readline())
        if "error" in answer:
            agent.stdin.close()
            raise SystemExit(f"{order}: {answer['error']}")

    ask({"op": "launch", "app": app, "home": home, "link": link})
    for kind, target, arrived, name in steps:
        ask(request(kind, target))
        ask({"op": "wait", "name": arrived, "timeout": 60})
        if name:
            ask({"op": "screenshot", "path": os.path.join(pictures, name + ".png")})
            print(name, flush=True)
    ask({"op": "stop"})


if __name__ == "__main__":
    main(*sys.argv[1:])
