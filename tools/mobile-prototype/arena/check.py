"""Entry smoke and the ordinary navigation failure. Does not open a window."""
import json
import os
import pathlib
import subprocess
import threading

os.chdir(pathlib.Path(__file__).parent)
out = pathlib.Path('.local')
out.mkdir(exist_ok=True)
with (out / 'startup.log').open('w') as log:
    env = dict(os.environ, ARENA_LAYOUT='1', ARENA_NORMAL='0')
    app = subprocess.Popen(['node', 'start.mjs'], env=env, text=True,
                           stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=log)
    timeout = threading.Timer(10, app.kill)
    timeout.start()
    try:
        def commit():
            lines = []
            for line in app.stdout:
                if line == 'end\n':
                    return lines
                lines.append(line.strip().split('\t'))
            raise AssertionError('host closed before commit, see .local/startup.log')

        first = commit()
        assert first[0][0] == 'layout'
        tree = json.loads(first[0][1])
        assert tree['type'] == 'View'
        button, = [row for row in first if row[0] == 'button']
        assert button[2] == 'Download from App Store'
        print(button[1], file=app.stdin, flush=True)
        assert first == commit()
    finally:
        app.stdin.close()
        app.wait()
        timeout.cancel()
trace = (out / 'startup.log').read_text()
assert 'registered arena_mobile_app' in trace
assert 'source Linking.openURL intercepted https://apps.apple.com/app/id6499444724' in trace
print('Arena registered, rendered the update gate and invoked intercepted Linking. Same UI.')
