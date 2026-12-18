"""Probe the existing development client in a private home on loopback Metro."""
import argparse
import json
import signal
import sqlite3
import subprocess
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, 'ios-layout')
import run, phone

args = argparse.ArgumentParser()
args.add_argument('--relaunch-after-pair',action='store_true')
args.add_argument('--pair', action='store_true')
args.add_argument('--resume')
args.add_argument('--no-capture',action='store_true',help='Skip evidence captures during input diagnosis')
args.add_argument('--motion-capture',action='store_true')
args.add_argument('--trace',action='store_true')
args.add_argument('--require-appearance',action='store_true')
args.add_argument('--repeat-picker',type=int,choices=range(1,21),default=1)
args.add_argument('--semantic-picker',action='store_true')
args.add_argument('--repeat-keyboard',type=int,choices=range(1,21),default=1)
args.add_argument('--keyboard',action='store_true')
args.add_argument('--dark',action='store_true')
args.add_argument('--picker', action='store_true')
args.add_argument('--switch',action='store_true')
args.add_argument('--drag-switch',action='store_true')
args.add_argument('--row-switch',action='store_true')
args.add_argument("--disable-animations",action="store_true")
args.add_argument('--travel',type=float,default=34.0)
args.add_argument('--ax-switch',action='store_true')
args.add_argument('--compare-switch',action='store_true',help='Record independent touch and accessibility cases in one process')
args.add_argument('--metro', type=int, required=True)
args.add_argument('--camera-denial', action='store_true')
options = args.parse_args()
if options.camera_denial:
    if any(v != args.get_default(k) for k,v in vars(options).items()
           if k not in ('metro','camera_denial','trace','require_appearance')):
        args.error('Camera denial requires a fresh unpaired capture')
    options.trace = True
if options.repeat_keyboard>1 and not (options.keyboard and options.no_capture):
    args.error('--repeat-keyboard requires --keyboard --no-capture')
if options.keyboard:
    if any((options.dark, options.picker, options.switch, options.drag_switch, options.row_switch,
            options.ax_switch, options.compare_switch, options.motion_capture)):
        args.error('Keyboard and Settings are separate cases')
    options.trace = True
if options.dark: options.trace = options.require_appearance = True
if options.dark and options.no_capture:
    args.error('--dark requires captures')
if options.motion_capture:
    if options.no_capture: args.error('--motion-capture requires captures')
    options.trace = options.require_appearance = True
if options.semantic_picker and not (options.picker and options.no_capture):
    args.error('--semantic-picker needs --picker --no-capture')
base = Path('.local/native-argo').resolve()
home = (base/options.resume).resolve() if options.resume else Path(tempfile.mkdtemp(prefix='app-', dir=base))
marker = home/'test-run'
if options.resume:
    if home.parent != base or not home.name.startswith('app-') or marker.read_text() != Path('.local/server-path').read_text():
        raise RuntimeError('Expected a private test home from the running fixture')
folder = Path(tempfile.mkdtemp(prefix='trial-', dir=home))
print(folder, flush=True)
if options.semantic_picker: (folder/'semantic').touch()
run.out = phone.out = str(base)
app = Path('.local/ios-app/App.app/Argo').resolve()
url = 'exp+argo://expo-development-client/?url=http%3A%2F%2Flocalhost%3A' + str(options.metro)
samples = []

def timeout(*_):
    raise TimeoutError('Native app reply deadline')

def record(stage, start, ack=None):
    row = dict(stage=stage, observed_ms=round((time.perf_counter()-start)*1000, 3))
    if ack is not None:
        row['ack_ms'] = round((ack-start)*1000, 3)
    samples.append(row)
    print(row, flush=True)
    (folder/'times.json').write_text(json.dumps(samples, indent=2))

def wait(predicate, name):
    end = time.perf_counter() + (65 if name in ("Resume Sessions", "Launch") else 20)
    while time.perf_counter() < end:
        if predicate():
            return
    items = p.controls()
    print('Visible', [i['label'][:48] for i in items if i['label'] and not any(c.isdigit() for c in i['label'])][:15], flush=True)
    views = str(p.ask(views=True)['views'])
    print('controllers',p.ask(editors=True)['controllers'])
    print('views', [v.strip().split(' ')[0] for v in p.ask(views=True)['views'] if 'Controller' in v or 'Alert' in v or 'Screen' in v][:25])
    print('Messages', [term for term in ['Cancel','Waiting','Connect','Server','Error','Try again','Allow','Settings'] if term in views])
    raise TimeoutError(name)

def visible(label):
    return lambda: any(label in (i['label'], i['id']) and i['box'][2] > 0 for i in p.controls())

def act(stage, check, **command):
    start = time.perf_counter()
    result = p.ask(**command)
    ack = time.perf_counter()
    if not result.get('ok', True):
        raise RuntimeError(stage + ' rejected')
    wait(check, stage)
    record(stage, start, ack)

def settled():
    return not p.ask(editors=True)['moving']

def save(name):
    if options.no_capture: return
    wait(settled, 'settle '+name)
    if options.dark and name in ('before-dark','settings','composer','returned','after-system'):
        wait(lambda: p.ask(style=True).get('scrolling') is False,'scroll indicators '+name)
        style = p.ask(style=True)
        (folder/(name+'-style.json')).write_text(json.dumps(style))
        print(name, style, flush=True)
    (folder/(name+'.json')).write_text(json.dumps(p.controls(), indent=2))
    if options.picker and name in ('menu-select','select','menu-reset-choice','reset-choice'):
        if p.ask(menuTransition=True)['moving']:
            p.picture(str(folder/(name+'-unfinished.png')),settle=False)
            raise TimeoutError(name+' geometry')
    path = folder/(name+'.png')
    p.picture(str(path), settle=False)
    if name in ('manual','denied','refused-again','2_key','Delete_key','keyboard','searched','cleared','blurred','sessions','settings','composer','returned','before-dark','after-system','appearance-System','appearance-Dark') or (options.picker and name in ('menu-select','select','menu-reset-choice','reset-choice','choice-reopened')):
        # Loading placeholders, menu geometry and labels continue to animate after the model changes.
        # Compare independently composited frames, without delaying input polls.
        first = path.read_bytes()
        (folder/(name+'-first.png')).write_bytes(first)
        previous = first
        deadline = time.monotonic()+25
        count = 1
        while time.monotonic()<deadline:
            p.picture(str(path), settle=False)
            count += 1
            current = path.read_bytes()
            if current == previous:
                print(name, 'stable rendered frame',count,flush=True)
                break
            previous = current
        else:
            raise TimeoutError('No stable rendered frame for '+name)

def field(keyboard, expected):
    editors = p.ask(editors=True, expected=expected)['editors']
    found = [e for e in editors if e['keyboard'] == keyboard]
    if len(found) != 1:
        raise RuntimeError('Ambiguous input')
    return found[0]

def enter(name, keyboard, text):
    index = field(keyboard, '')['index']
    act('focus '+name, lambda: field(keyboard, '')['focused'], editors=True, focusIndex=index)
    act('type '+name, lambda: field(keyboard, text)['matches'], type=text)

def waiting():
    return p.ask(editors=True)['readyForApproval']

def persisted_pair():
    manifest = home/'Library/Application Support/app.argo.dev/RCTAsyncLocalStorage_V1/manifest.json'
    try:
        data = json.loads(manifest.read_text())
        known = data.get('known-servers','')
        return '127.0.0.1' in known and bool(data.get('looking-at-server'))
    except (FileNotFoundError,json.JSONDecodeError):
        return False

def pair():
    global p
    owner = subprocess.Popen(['node','ios-argo/pair.mjs'], stdin=subprocess.PIPE,
                             stdout=subprocess.PIPE, text=True)
    try:
        invite = json.loads(owner.stdout.readline())
        enter('address', 3, invite['address'])
        enter('code', 4, invite['ticket'])
        wait(lambda: ''.join(i['label'] for i in p.controls() if i['type']=='RCTAccessibilityElement' and i['label'].isdigit()) == invite['ticket'], 'Rendered code')
        owner.stdin.write('submit\n')
        owner.stdin.flush()
        if owner.stdout.readline().strip() != 'armed':
            raise RuntimeError('Pending request, retry after expiry')
        if options.trace: p.ask(editors=True, observePresentation=True)
        act('connect', waiting, activate='Connect')
        start = time.perf_counter()
        owner.stdin.write('verified-waiting\n')
        owner.stdin.flush()
        if owner.stdout.readline().strip() != 'allowed':
            raise RuntimeError('Approval failed')
        ack = time.perf_counter()
        record('approval reply', start)
        marker.write_text(Path('.local/server-path').read_text())
        if not options.relaunch_after_pair:
            try:
                wait(lambda: sessions() and not p.ask(editors=True)['waiting'], 'Paired Sessions after alert dismissal')
            finally:
                if options.trace: p.ask(editors=True, snapshotPresentation=True)
            record('allow to Sessions', start, ack)
        else:
            wait(lambda: sessions() and persisted_pair(), 'persisted private Server')
            record('allow to persisted Sessions behind presentation', start, ack)
            modal = p.ask(editors=True)['waiting']
            (folder/'relaunch.json').write_text(json.dumps(dict(waitingAlert=modal)))
            print('Explicit process relaunch, waiting alert present:',modal,flush=True)
            p.close()
            p.log.close()
            (home/'log.txt').rename(folder/'pair.log')
            launched = time.perf_counter()
            p = phone.Phone(str(app), str(home), url)
            ready = time.perf_counter()
            wait(lambda: sessions() and not p.ask(editors=True)['waiting'], 'Resume Sessions')
            record('paired relaunch', launched, ready)

    finally:
        owner.stdin.close()
        if owner.poll() is None:
            owner.terminate()
        owner.wait(timeout=5)

def sessions():
    rows = p.controls()
    # The isolated fixture has no projects. The scroll view itself is
    # already mounted while the native skeleton still covers the list.
    return (any(i['id']=='sessions-scroll' for i in rows)
            and any(i['label']=='No Projects yet' for i in rows)
            and not any(i['label'] in ('Loading','Loading Sessions') for i in rows))

def drawer_row():
    return next((i for i in p.controls() if i['label']=='Settings' and i['type']=='RCTViewComponentView' and i['box'][0]>=16), None)

def tap(name, xy, check, to=None):
    capture = options.motion_capture and name in ('Composer','back')
    if options.trace and not p.ask(trace=True,motion=capture).get('ok'):
        raise RuntimeError('RNSScreen trace unavailable')
    try:
        if options.keyboard or options.camera_denial:
            def released_and_changed():
                return p.ask(progress=True)['released'] and check()
            observed = released_and_changed
        else:
            observed = check
        act(name, observed, **{'from':xy, 'to':to or xy, 'seconds':0.24 if to else 0.06})
        if options.trace and options.require_appearance and name in ('Composer','back','reopen','back after toggle','back after choice'):
            wait(lambda: p.ask(progress=True)['appeared'], 'viewDidAppear '+name)
        wait(settled, name+' animations')
    finally:
        if options.trace:
            result = p.ask(trace=False)
            rows = result['rows']
            (folder/(name+'-frames.json')).write_text(json.dumps(rows))
            if capture:
                layers = result.get('layers',[])
                if not layers:
                    raise RuntimeError('No presentation samples for '+name)
                for path in layers:
                    if not Path(path).resolve().is_relative_to(home):
                        raise RuntimeError('Unexpected motion archive path')
                subprocess.run([str(base/'composite'),str(folder/(name+'-motion.png')),*layers],
                               check=True,timeout=30)

def camera_case():
    def status(stage=None):
        row = p.ask(camera='status')
        if stage:
            (folder/(stage+'.json')).write_text(json.dumps(row, indent=2))
            print(stage,row,flush=True)
        if not row.get('ok') or row['blockedStarts']:
            raise RuntimeError('Camera fixture unavailable or capture attempted')
        return row

    def center(label):
        box, = [i['box'] for i in p.controls() if i['label']==label and phone.on_screen(i)]
        x,y,w,h = box
        return [x+w/2,y+h/2]

    wait(lambda: status()['reads'] and visible('Continue')(), 'Camera read')
    initial = status('camera-initial')
    if initial['requests'] or initial['denied'] or p.ask(camera='deny').get('ok'):
        raise RuntimeError('Expected unrequested permission')
    tap('Continue',center('Continue'),lambda: status()['pending']==1)
    status('camera-pending')
    act('deny',lambda: visible('Camera access is off')() and visible('Open Settings')(),camera='deny')
    save('denied')
    tap('manual',center('Enter code instead'),visible('Address'))
    wait(lambda: field(4,'')['focused'] and visible('2_key')(), 'numeric keyboard')
    save('manual')
    (folder/'manual-views.txt').write_text('\n'.join(p.ask(views=True)['views']))
    (folder/'manual-editor.json').write_text(json.dumps(field(4,'')))
    for key,expected in [('2_key','2'),('Delete_key','')]:
        item, = [i for i in p.controls() if i['id']==key and i['type']=='TUIKBKeyView' and phone.on_screen(i)]
        x,y,w,h = item['box']
        def applied():
            state = field(4,expected)
            return state['focused'] and state['matches'] and visible('2')()==bool(expected)
        tap(key,[x+w/2,y+h/2],applied)
        (folder/(key+'-editor.json')).write_text(json.dumps(field(4,expected)))
        save(key)
    tap('scan again',center('Scan instead'),lambda: visible('Camera access is off')() and not visible('2_key')())
    save('refused-again')
    end = status('camera-final')
    if (not end['deniedReads'] or end['pending'] or end['requests']!=1
            or end['completions']!=1 or p.ask(camera='deny').get('ok')):
        raise RuntimeError('Expected exactly one denial and a subsequent read')

def suggestion():
    return next((r for r in p.controls() if r['label']=='Follow-up suggestions'), None)

def saved_preference(expected):
    path = home/'Library/Application Support/app.argo.dev/RCTAsyncLocalStorage_V1/manifest.json'
    try:
        value = json.loads(path.read_text()).get('follow-up-suggestions')
    except (FileNotFoundError, json.JSONDecodeError):
        return False
    return value == ('true' if expected=='1' else 'false')

def toggle_case(composer):
    if options.disable_animations:
        assert p.ask(disableAnimations=True)["ok"]
        (folder/"animations-disabled").touch()
    original = suggestion()['value']
    if original not in ('0','1'):
        raise RuntimeError('Expected switch accessibility value')
    changed = '0' if original == '1' else '1'

    def flip(stage, expected):
        x,y,w,h = suggestion()['box']
        check = lambda: (suggestion() or {}).get('value')==expected
        if options.ax_switch:
            act(stage+' accessibility', check, activate='Follow-up suggestions')
        elif options.row_switch:
            tap(stage+' row',[x+w/2,y+h/2],check)
        elif options.drag_switch:
            left,right = [x+w-48,y+h/2],[x+w-14,y+h/2]
            start = right if expected=='0' else left
            finish = [start[0]+(-1 if expected=='0' else 1)*options.travel,start[1]]
            tap(stage+' drag', start, check, to=finish)
        else:
            tap(stage, [x+w-(48 if expected=='0' else 14),y+h/2], check)
        wait(lambda: saved_preference(expected), stage+' AsyncStorage')
        (folder/(stage+'-stored.json')).write_text(json.dumps(dict(enabled=expected=='1')))
        wait(settled, stage+' settle')

    try:
        flip('toggle', changed)
        save('changed')
        tap('back after toggle', [38,85], lambda: visible('Composer')() and not suggestion())
        wait(settled, 'Settings after toggle')
        tap('reopen', composer, lambda: bool(suggestion()))
        save('reopened')
        if suggestion()['value'] != changed:
            raise RuntimeError('Switch did not persist on reentry')
    finally:
        if suggestion() and suggestion()['value']==changed:
            flip('restore', original)
            save('restored')

def picker_case(composer, trial):
    global folder
    parent = folder
    folder = trial
    try:
        exercise_picker(composer)
    finally:
        folder = parent

def query(**order):
    matches = p.ask(**order)['matches']
    if len(matches)>1:
        raise RuntimeError('Ambiguous menu element')
    return matches[0] if matches else {}

def theme_choice():
    manifest = home/'Library/Application Support/app.argo.dev/RCTAsyncLocalStorage_V1/manifest.json'
    try:
        return json.loads(manifest.read_text()).get('theme-choice','system')
    except (FileNotFoundError,json.JSONDecodeError):
        return None

def theme_row():
    # The row's visible title may be absent from the accessibility tree.
    # Require the actual hit-tested button offering Dark in its native menu.
    button = query(button='Dark')
    return button if button and 140 < button['xy'][1] < 790 else None

def choose_theme(target):
    if not theme_row():
        tap('scroll to '+target,[201,700],theme_row,to=[201,300])
    wait(lambda: theme_row() and settled(), 'appearance row')
    save('scrolled-'+target)
    tap('appearance '+target,theme_row()['xy'],lambda: query(choice=target))
    wait(lambda: not p.ask(menuTransition=True)['moving'],'appearance open')
    save('appearance-menu-'+target)
    def applied():
        row = theme_row()
        return (theme_choice()==target.lower() and row and row['title']==target
                and not any('ContextMenu' in c for c in p.ask(editors=True)['controllers']))
    tap('theme '+target, query(choice=target)['xy'], applied)
    wait(lambda: not p.ask(menuTransition=True)['moving'] and applied(),'appearance closed')
    (folder/('theme-'+target+'.json')).write_text(json.dumps(dict(choice=theme_choice())))
    save('appearance-'+target)
    before = json.loads((folder/'before-dark.json').read_text())
    y = next(i['box'][1] for i in before if i['label']=='Composer')
    tap('top '+target,[201,300],lambda: any(i['label']=='Composer' and
        abs(i['box'][1]-y)<0.01 for i in p.controls()),to=[201,760])

def exercise_picker(composer):
    if options.disable_animations:
        assert p.ask(disableAnimations=True)["ok"]
        (folder/"animations-disabled").touch()
    original, selected = 'Agent default', '50k tokens'
    def button():
        return query(button=selected)
    def stored(title):
        run_home = Path(marker.read_text().strip()).resolve()
        if (run_home.parent!=base.parent or not run_home.name.startswith('server.') or
                marker.read_text()!=Path('.local/server-path').read_text()):
            raise RuntimeError('Private Run changed')
        db = sqlite3.connect((run_home/'argo.db').as_uri()+'?mode=ro',uri=True)
        try:
            row = db.execute('SELECT auto_compact_tokens FROM server_settings WHERE singleton=1').fetchone()
            return (row[0] if row else None)==(50000 if title==selected else None)
        finally:
            db.close()
    def choose(stage, expected, target):
        wait(lambda: button().get('title')==expected, 'menu title '+expected)
        opened = time.perf_counter()
        tap('open '+stage, button()['xy'], lambda: query(choice=target))
        if not options.semantic_picker:
            wait(lambda: not p.ask(menuTransition=True)['moving'],stage+' open geometry')
            record(stage+' menu ready',opened)
        if stage!='reset-choice': save('menu-'+stage)
        else:
            try: save('menu-'+stage)
            except TimeoutError:
                (folder/'geometry-failed').touch()
                print('Missing reset menu geometry',flush=True)
        def applied():
            return (button().get('title')==target and
                    not any('ContextMenu' in c for c in p.ask(editors=True)['controllers']) and
                    stored(target))
        chosen = time.perf_counter()
        tap(stage, query(choice=target)['xy'], applied)
        if not options.semantic_picker:
            wait(lambda: not p.ask(menuTransition=True)['moving'] and applied(),stage+' closed geometry')
            record(stage+' settled',chosen)
        (folder/(stage+'-stored.json')).write_text(json.dumps(dict(title=target)))
        save(stage)
    if not stored(original):
        raise RuntimeError('Expected Agent default in the isolated Run')
    try:
        choose('select', original, selected)
        tap('back after choice',[38,85],lambda: visible('Composer')() and not suggestion())
        tap('reopen',composer,lambda: button().get('title')==selected)
        save('choice-reopened')
    finally:
        if button().get('title')==selected:
            choose('reset-choice',selected,original)

def close_development_menu():
    controls = p.controls()
    if not any(i['label'].startswith('Runtime version: exposdk:') for i in controls):
        return
    [close] = [i for i in controls if i['label']=='Close']
    x,y,w,h = close['box']
    tap('dismiss Expo onboarding',[x+w/2,y+h/2],lambda: not any(
        i['label'].startswith('Runtime version: exposdk:') for i in p.controls()))

def keyboard_case():
    global folder, samples
    close_development_menu()
    parent = folder
    history = samples
    try:
        for i in range(options.repeat_keyboard):
            if options.repeat_keyboard>1:
                folder = parent/('round-%02d'%i)
                folder.mkdir()
                samples = []
            start = time.perf_counter()
            exercise_keyboard()
            record('keyboard round', start)
    finally:
        folder, samples = parent, history

def exercise_keyboard():
    save('sessions')
    def search(text):
        found = [e for e in p.ask(editors=True,expected=text)['editors']
                 if e['type']=='UISearchBarTextField']
        if len(found)>1:
            raise RuntimeError('Ambiguous Sessions search field')
        return found[0] if found else {}

    def key(name):
        found = [i for i in p.controls() if i['type']=='TUIKBKeyView'
                 and i['id']==name+'_key' and phone.on_screen(i)]
        if len(found)>1:
            raise RuntimeError('Ambiguous keyboard key')
        return found[0] if found else {}

    def center(box):
        x,y,w,h = box
        return [x+w/2,y+h/2]

    def observed(stage,expected):
        field = search(expected)
        if not field.get('matches'):
            raise RuntimeError('Unexpected search value at '+stage)
        (folder/(stage+'-editor.json')).write_text(json.dumps(field))

    field = search('')
    if field.get('focused',True) or field.get('length') or key('a'):
        raise RuntimeError('Expected empty inactive search')
    tap('focus search',center(field['bounds']),lambda: search('').get('focused') and key('a'))
    save('keyboard')
    observed('keyboard','')
    for stage,name,expected in [('letter a','a','a'),('letter r','r','ar'),('delete r','delete','a'),('delete a','delete','')]:
        def changed():
            state = search(expected)
            return state.get('focused') and state['matches']
        xy = center(key(name)['box'])
        start = time.perf_counter()
        tap(stage,xy,changed)
        if expected:
            wait(lambda: any('matches "'+expected+'"' in i['label'] for i in p.controls()),
                 'applied '+stage)
        else:
            wait(visible('No Projects yet'),'cleared Sessions query')
        record(stage+' applied',start)
        observed(stage,expected)
        (folder/(stage+'-input.json')).write_text(json.dumps(dict(key=name+'_key',xy=xy,applied=expected)))
        if stage=='letter r':
            wait(visible('No matching Sessions'),'applied Sessions query')
            save('searched')
    wait(visible('No Projects yet'),'cleared Sessions query')
    save('cleared')
    # UIKit exposes no semantic Close button here. Use the right-hand
    # control next to the measured field on the 402-point phone.
    x,y,w,h = search('')['bounds']
    tap('blur search',[(x+w+phone.width)/2,y+h/2],lambda: not search('').get('focused',True) and not key('a'))
    wait(lambda: search('').get('bounds')==field['bounds'] and sessions(), 'initial search layout')
    observed('blurred','')
    save('blurred')

def settings():
    close_development_menu()
    if not options.no_capture: save('sessions')
    tap('drawer', [39,85], drawer_row)
    if not options.no_capture: save('drawer')
    x,y,w,h = drawer_row()['box']
    tap('settings', [x+w/2,y+h/2], lambda: visible('Composer')() and not visible('Close navigation')())
    if not options.dark:
        return settings_body()
    if theme_choice() != 'system':
        raise RuntimeError('Expected System in private home')
    save('before-dark')
    try:
        choose_theme('Dark')
        settings_body()
    finally:
        if theme_choice()=='dark':
            if suggestion():
                tap('back for restoration',[38,85],lambda: visible('Composer')() and not suggestion())
            choose_theme('System')
            save('after-system')

def settings_body():
    save('settings')
    row = next(i for i in p.controls() if i['label']=='Composer')
    x,y,w,h = row['box']
    tap('Composer', [x+w/2,y+h/2], lambda: any('Follow-up suggestions' in i['label'] for i in p.controls()))
    save('composer')
    if options.picker:
        global_case = folder
        for i in range(options.repeat_picker):
            trial = global_case if options.repeat_picker==1 else global_case/('round-%02d'%i)
            trial.mkdir(exist_ok=True)
            start = time.perf_counter()
            picker_case([x+w/2,y+h/2], trial)
            record('picker round',start)
    if options.compare_switch:
        original = suggestion()['value']
        options.switch = True
        try:
            toggle_case([x+w/2,y+h/2])
        except TimeoutError as exc:
            if str(exc)!='toggle' or suggestion()['value']!=original or not saved_preference(original):
                raise
            (folder/'touch-failed.json').write_text(json.dumps(dict(stage=str(exc),unchanged=True)))
            print('FAIL injected switch, starting independent accessibility case',flush=True)
        options.switch = False
        options.ax_switch = True
        toggle_case([x+w/2,y+h/2])
    elif options.switch or options.ax_switch or options.drag_switch or options.row_switch:
        toggle_case([x+w/2,y+h/2])
    tap('back', [38,85], lambda: visible('Composer')() and not suggestion())
    save('returned')
    if (folder/'geometry-failed').exists(): raise RuntimeError('Unsettled menu geometry')
    if (folder/'touch-failed.json').exists():
        raise RuntimeError('Touch failed. Separate accessibility case completed')

signal.signal(signal.SIGALRM, timeout)
signal.alarm(300)
begin = time.perf_counter()
p = phone.Phone(str(app), str(home), url)
try:
    ready = time.perf_counter()
    if options.resume:
        wait(sessions, 'Resume Sessions')
        record('resume process', begin, ready)
    else:
        wait(visible('Enter code instead'), 'Launch')
        record('launch', begin, ready)
        close_development_menu()
        save('initial')
        if options.camera_denial:
            camera_case()
        else:
            act('enter code instead', visible('Address'), activate='Enter code instead')
            save('code')
            if options.pair:
                pair()
            else:
                enter('digit', 4, '7')
                wait(visible('7'), 'Rendered digit')
                save('digit')
                enter('address', 3, '127.0.0.1')
                save('address')
    if options.resume or options.pair:
        keyboard_case() if options.keyboard else settings()
finally:
    signal.alarm(0)
    if p.process.poll() is None:
        try:
            p.close()
        except subprocess.TimeoutExpired:
            p.process.terminate()
            p.process.wait(timeout=10)
            raise

# Preserve only counts. The private home log is overwritten on resume.
if options.require_appearance:
    paths = [home/'log.txt']
    if (folder/'pair.log').exists():
        paths.append(folder/'pair.log')
    counts = dict(unbalanced=0, attached=0, dismissed=0)
    for path in paths:
        with path.open(errors='replace') as stream:
            for line in stream:
                counts['unbalanced'] += 'Unbalanced calls to begin/end appearance transitions' in line
                counts['attached'] += 'host: attached RNSNavigationController state 2' in line
                counts['dismissed'] += 'host: dismissal completed attached=0 presented=0' in line
    (folder/'appearance-counts.json').write_text(json.dumps(counts, indent=2))
    print('Appearance audit',counts,flush=True)
    if counts['unbalanced']:
        raise RuntimeError('UIKit reported unbalanced appearance transitions')
