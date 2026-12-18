"""Local JSONL switcher for the two approved prototype targets."""
import json
import os
from pathlib import Path
import subprocess
import sys

os.chdir(Path(__file__).resolve().parent)
commands = {
    'argo': (['bash', 'run.sh', '--paired', '--agent'], 'button.composer'),
    'arena': (['bash', 'arena/run.sh'], 'button.menubutton'),
}
scanner = os.getenv('PROBE_FIRST_SCREEN') == '1' and os.getenv('PROBE_PERMISSION_SERVICE') == '1'
dual = os.getenv('PROBE_FIRST_SCREEN') == '1' and os.getenv('PROBE_EXPO_ADDRESS') == '1'
if scanner or dual:
    commands['argo'] = (commands['argo'][0], 'button.continue')
apps = {}
device_style = "light"
device_motion = False
active = None
# Order above Home, distinct from retained processes. Explicit Home leaves
# both apps alive but prevents a later Back from reopening a hidden app.
tasks = []


def stop(name):
    global active
    proc = apps.pop(name)
    if name in tasks: tasks.remove(name)
    if active == name:
        active = None
    proc.stdin.close()
    # While recording the launch cache, the JDK writes it as the host exits.
    if proc.wait(timeout=170 if os.getenv('PROBE_AOT') == 'record' else 12):
        raise RuntimeError(f'{name} exited abnormally')


def write_request(name, op, **args):
    proc = apps[name]
    payload = dict(timeout_ms=8000) | args | {'op': op}
    print(json.dumps(payload, separators=(',', ':')), file=proc.stdin, flush=True)


def read_reply(name):
    line = apps[name].stdout.readline()
    if not line:
        raise RuntimeError(f'{name} disconnected')
    result = json.loads(line)
    if 'error' in result:
        raise ValueError(result['error'])
    return result


def send(name, op, **args):
    write_request(name, op, **args)
    return read_reply(name)


def broadcast_style(value, at=None, **_):
    global device_style
    if not os.getenv('PROBE_APPEARANCE') or scanner or dual:
        raise ValueError('appearance unavailable')
    if value not in ('light','dark'):
        raise ValueError('invalid system style')
    if at is not None and (not isinstance(at,dict) or set(at)!=set(apps)):
        raise ValueError('expected frames for all running apps')
    frames = {}
    for name in apps:
        snapshot = send(name,'inspect',full=True)
        if 'colorScheme' not in snapshot['tree'] or 'transition' in snapshot['tree']:
            raise ValueError(f'{name} appearance unavailable')
        frames[name] = snapshot['frame']
        if at is not None and (type(at[name]) is not int or at[name]!=frames[name]):
            raise ValueError('stale frame')
    # Commit the device setting once. Always drain every issued request, even
    # when one retained process fails. Reapplying the same style retries it.
    device_style = value
    pending = []
    results = {}
    failures = {}
    for name, frame in frames.items():
        try:
            write_request(name,'systemAppearance',value=value,at=frame,since=frame)
            pending.append(name)
        except OSError as error:
            failures[name] = str(error)
    for name in pending:
        try:
            results[name] = read_reply(name)
            results[name]["base"] = frames[name]
        except (OSError, ValueError, RuntimeError) as error:
            failures[name] = str(error)
    reply = dict(style=device_style, windows=results)
    if failures:
        reply.update(error='incomplete appearance delivery',failures=failures)
    return reply


def hide():
    global active
    if active:
        hidden = send(active, 'background')
        if hidden['state'] != 'background':
            raise RuntimeError('failed to hide window')
        active = None
        return hidden['us']


def activate(name, launch_link=False):
    global active
    if active == name:
        return send(name, 'inspect', full=True)
    hidden_us = hide()
    resuming = name in apps
    try:
        if resuming:
            result = send(name, 'foreground', full=True)
            if result['state'] != 'active':
                raise RuntimeError('failed to show window')
        else:
            cmd, target = commands[name]
            env = dict(os.environ, PROBE_LAUNCH_COMPOSER='1' if launch_link else '0', PROBE_DEVICE_STYLE=device_style, PROBE_DEVICE_MOTION=str(int(device_motion)), PROBE_SWITCHER='1', PROBE_ACK='1', PROBE_SURFACE='1', ARENA_MEDIA='0',
                       ARENA_NORMAL='1' if name == 'arena' else '0', ARENA_LOCALE_TEST='1')
            if name == 'arena':
                if os.getenv('PROBE_ANDROID_STATE')=='1' and os.getenv('PROBE_NO_LOCALE_EXTRA')=='1':
                    env['ARENA_LOCALE_TEST']='0'
                if os.getenv('PROBE_ANDROID_IME')=='1' and os.getenv('PROBE_ANDROID_STATE')=='1':
                    env['PROBE_SEARCH_INPUT']='1'
                if dual:
                    env['PROBE_SEARCH_INPUT']='1'
                for flag in ('PROBE_COMPOSE', 'PROBE_ARGO_ACTIVITY', 'PROBE_EXPO_ADDRESS','PROBE_SOURCE', 'PROBE_FIRST_SCREEN', 'PROBE_PERMISSION_SERVICE'):
                    env.pop(flag, None)
            apps[name] = subprocess.Popen(cmd, env=env, stdin=subprocess.PIPE,
                                          stdout=subprocess.PIPE, text=True)
            if launch_link:
                target='picker.auto-compact'
            # A phone in another state, such as one that never paired, opens on another screen.
            if name == 'argo':
                target = os.getenv('PROBE_OPEN_TARGET', target)
            # A busy Mac slows a cold start; the measured time is reported either way.
            result = send(name, 'launch', timeout_ms=30000, full=True, until={'id': target, 'enabled': True})
        active = name
        if name in tasks: tasks.remove(name)
        tasks.append(name)
        result['hide_us'] = hidden_us
        return result
    except Exception:
        if name in apps and not resuming:
            stop(name)
        raise


def broadcast_motion(enabled, at=None, **_):
    global device_motion
    if os.getenv('PROBE_ANDROID_STATE')!='1' or scanner or dual:
        raise ValueError('Android motion unavailable')
    if type(enabled) is not bool:
        raise ValueError('invalid motion setting')
    if at is not None and (not isinstance(at,dict) or set(at)!=set(apps)):
        raise ValueError('expected frames for all running apps')
    frames={}
    for name in apps:
        snapshot=send(name,'inspect',full=True)
        if 'transition' in snapshot['tree']:
            raise ValueError('navigation transition in progress')
        frames[name]=snapshot['frame']
        if at is not None and (type(at[name]) is not int or at[name]!=frames[name]):
            raise ValueError('stale frame')
    device_motion=enabled
    windows={}
    failures={}
    for name,frame in frames.items():
        try:
            windows[name]=send(name,'reduceMotion',enabled=enabled,at=frame)
        except (ValueError,RuntimeError,OSError) as e:
            failures[name]=str(e)
    reply=dict(enabled=enabled,windows=windows)
    if failures:
        reply.update(error='incomplete motion delivery',failures=failures)
    return reply


def dispatch(op, app=None, **args):
    # Check the requested runtime before activate() can hide a live guest.
    # Legacy diagnostics without a platform retain their existing behaviour.
    platform=args.pop('platform',None)
    if platform=='ios':
        raise ValueError('unsupported iOS runtime: UIKit and iOS SwiftUI unavailable')
    if platform is not None and (platform!='android' or os.getenv('PROBE_ANDROID_STATE')!='1'
            or os.getenv('PROBE_LAYOUTLIB')!='1' or (app=='argo' and os.getenv('PROBE_COMPOSE')!='1')):
        raise ValueError('requested platform unavailable')
    if op=='reduceMotion' and app is None:
        return broadcast_motion(**args)
    if op == 'systemAppearance' and app is None:
        return broadcast_style(**args)
    if op == 'list':
        return {'apps': {n: 'active' if n == active else 'background' if n in apps
                         else 'stopped' for n in commands}}
    if op == 'home':
        hide()
        tasks.clear()
        return {}
    if app not in commands:
        raise ValueError('unknown app')
    if op == 'openURL':
        if app!='argo' or os.getenv('PROBE_FIRST_SCREEN')=='1' or args.get('url')!='argo:///settings/composer':
            raise ValueError('unsupported local URL')
        if app not in apps:
            if 'at' in args: raise ValueError('stale frame')
            return dict(activate(app,True),delivery='initial')
        before=send(app,'inspect',full=True)
        if 'at' in args and args['at']!=before['frame']: raise ValueError('stale frame')
        if 'button.composer' not in before['tree'] or 'transition' in before['tree']:
            raise ValueError('requires paired Settings')
        mode='active' if active==app else 'resume'
        ready=activate(app)
        return dict(send(app,'incomingURL',url=args['url'],at=ready['frame'],full=True),delivery=mode)
    if op == 'open':
        result = activate(app)
        if 'until' in args:
            return send(app, 'wait', **args)
        return result
    if app not in apps:
        raise ValueError('app is stopped')
    if op == 'close':
        stop(app)
        return {}
    if op == 'systemAppearance':
        return send(app, op, **args)
    if op not in ('logs', 'memoryWarning', 'inspect'):
        if active != app:
            raise ValueError('app is backgrounded')
        if (dual or (app=="arena" and os.getenv("PROBE_ANDROID_IME")=="1")) and op in ('keyboard','dismissKeyboard','restoreKeyboard','return'):
            return send(app,op,**args)
        if op in ('decision','fixture') and scanner and app == 'argo':
            return send(app, op, **args)
        if op not in ('imeStep','fontScale','hardwareBack','incomingURL', 'reduceMotion', 'windowFocus', 'accessibility', 'activate', 'escape', 'touchDown', 'touchUp', 'cancelTouch', 'moveTouch', 'wait', 'tap', 'type', 'edit', 'keyPress', 'imeState', 'setComposingText', 'commitText', 'finishComposingText', 'fieldTouch', 'selectRange', 'selection', 'choose', 'focus', 'back', 'screenshot'):
            raise ValueError('unsupported device operation')
    reply=send(app, op, **args)
    if op=='hardwareBack' and reply.get('moveTaskToBack'):
        if active!=app or not tasks or tasks[-1]!=app or not reply['defaultInvoked']:
            raise RuntimeError('inconsistent task ownership')
        reply['hide_us']=hide()
        tasks.pop()
        reply.update(state='background',focused=False,nextWindow=None)
        if tasks:
            # A return must never cold-launch an app or create a new pairing.
            previous=tasks[-1]
            if previous not in apps: raise RuntimeError('previous task missing')
            visible=activate(previous)
            if not visible.get('focused'): raise RuntimeError('task failed to regain focus')
            reply['nextWindow']=dict(visible,app=previous)
    return reply


if __name__ == '__main__':
    try:
        for line in sys.stdin:
            request = {}
            try:
                request = json.loads(line)
                if not isinstance(request, dict):
                    raise ValueError('expected object')
                reply = dispatch(**request)
            except (ValueError, TypeError, OSError, RuntimeError) as error:
                reply = {'error': str(error)}
            if isinstance(request, dict):
                reply.update(app=request.get('app'), id=request.get('id'))
            print(json.dumps(dict(reply, active=active), separators=(',', ':')), flush=True)
    finally:
        for name in list(apps):
            stop(name)
