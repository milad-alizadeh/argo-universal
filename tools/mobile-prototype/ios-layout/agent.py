"""JSONL agent for one iOS app on the UIKit host: one request a line on stdin, one answer a line.

launch {app, home, link?} · inspect · tap {name} or {at: [x, y]} · hold {name, seconds}
drag {from, to, seconds?} · type {text} · open {link} · wait {name, timeout?}
screenshot {path} · stop
"""

import json
import sys

from phone import Phone, on_screen

def act(phone, request):
    op = request["op"]
    if op == "inspect":
        return {"controls": [control for control in phone.controls() if on_screen(control)]}
    if op in ("tap", "hold"):
        seconds = request.get("seconds", 0.06 if op == "tap" else 0.8)
        if "at" in request:
            return phone.ask(**{"from": request["at"]}, seconds=seconds)
        return phone.tap(request["name"], request.get("timeout", 20), seconds)
    if op == "drag":
        return phone.ask(**{"from": request["from"], "to": request["to"]},
                         seconds=request.get("seconds", 0.25))
    if op == "type":
        return phone.ask(type=request["text"])
    if op == "open":
        return phone.ask(open=request["link"])
    if op == "wait":
        return {"control": phone.find(request["name"], request.get("timeout", 20))}
    if op == "screenshot":
        phone.picture(request["path"])
        return {"path": request["path"]}
    raise ValueError(f"unknown op {op}")


def main():
    phone = None
    for line in sys.stdin:
        request = json.loads(line)
        try:
            if request["op"] == "launch":
                phone = Phone(request["app"], request["home"], request.get("link"))
                answer = {"ready": True}
            elif request["op"] == "stop":
                phone.close()
                answer, phone = {"ok": True}, None
            else:
                answer = act(phone, request)
        except (LookupError, ValueError, RuntimeError, KeyError, AttributeError) as error:
            answer = {"error": f"{type(error).__name__}: {error}"}
        print(json.dumps(answer), flush=True)
    if phone:
        phone.close()


if __name__ == "__main__":
    main()
