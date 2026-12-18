import os, subprocess, signal, sys, time, json
from pathlib import Path

env = dict(os.environ, PAIR_RUN='1', PROBE_INITIAL_MOTION='false', PROBE_INITIAL_URL='', PROBE_INITIAL_SCHEME='light', PROBE_INITIAL_STATE='active')
def send(proc, line):
    print(line, file=proc.stdin, flush=True)

def frame(proc, depth, value=None, selected=None):
    rows = []
    for line in proc.stdout:
        if line.strip() == 'requestTick':
            send(proc, 'tick')
        elif line.strip() == 'end':
            if any(r[0]=='pages' and len(json.loads(r[1])['tags'])==depth for r in rows):
                if depth==2 and not all(any(r[0]==kind and r[4]=='ready' for r in rows) for kind in ('Switch','ExpoPicker')):
                    rows=[]
                    continue
                if selected and not any(r[0]=='ExpoPicker' and r[3]==selected for r in rows):
                    rows=[]
                    continue
                if value is None or any(r[0]=='Switch' and r[3]==value for r in rows):
                    return rows
            rows=[]
        else:
            rows.append(line.rstrip('\n').split('\t'))
    raise RuntimeError('App bridge exited')

sys.path.insert(0,'.local/argo-layout-5ca41f0f4a1faefda7c413e2b9a98432021d76b1')
import run
out = Path('.local/ios-argo').resolve()
run.out = str(out)
def request(action, rows=(), name=None, option=None):
    path = str(directory / (name+'.caar')) if name and capture else None
    send(phone,json.dumps(dict(action=action,rows=rows,capture=path,option=option)))
    line=phone.stdout.readline()
    if not line:
        raise RuntimeError(f'{action} exited {phone.wait()}')
    state=json.loads(line)
    trace.append(dict(action=action,state=state,bytes=len(line.encode()),ms=elapsed()))
    return state

def mount(depth,name,value=None,selected=None):
    rows=frame(app,depth,value,selected)
    for r in rows:
        if r[0]=='button' and r[2].startswith('Servers'):
            slot = json.loads(r[4])
            slot.pop('value', None)
            slot.pop('accessibilityLabel', None)
            r[2] = 'Servers'
            r[4] = json.dumps(slot)
    state=request('mount',rows,name)
    assert state['depth']==depth and state['cells']>0
    if depth==2:
        picker=next(r for r in rows if r[0]=='ExpoPicker')
        trace[-1]['app_selection']=picker[3]
        assert state['displayed']==picker[3]
        switch=next(r for r in rows if r[0]=='Switch')
        assert state['switch']==(switch[3]=='true')
    return state

def fresh_read(expected):
    # A separate query client cannot reuse the writer's in-memory cache.
    begin=time.perf_counter_ns()
    with subprocess.Popen(['node','bridge.mjs','--pair'],env=env,text=True,
            stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL) as reader:
        try:
            settings=frame(reader,1)
            action=next(r[1] for r in settings if r[0]=='button' and r[2]=='Composer')
            send(reader,action)
            rows=frame(reader,2)
            actual=next(r[3] for r in rows if r[0]=='ExpoPicker')
            trace.append(dict(action='fresh-reader',selected=actual,ms=(time.perf_counter_ns()-begin)/1e6))
            assert actual==expected, (actual,expected)
        finally:
            reader.terminate()

def choose(label,index,name):
    global started
    started=time.perf_counter_ns()
    state=request('choose',option=label)
    assert state['event']==f'selection {index}' and state['displayed']==label
    send(app,state['event'])
    return mount(2,name,selected=label)

def timeout(*_):
    raise TimeoutError('No matching response')

signal.signal(signal.SIGALRM,timeout)
import tempfile
directory = Path(tempfile.mkdtemp(dir=out,prefix="flow-"))
print(directory,flush=True)
run.out = str(directory)
dark = '--dark' in sys.argv
env['PROBE_INITIAL_SCHEME'] = 'dark' if dark else 'light'
runtime = run.environment()
trace = []
capture = True
def elapsed():
    return (time.perf_counter_ns()-started)/1e6

started=time.perf_counter_ns()
with subprocess.Popen([out/'Probe.app/Probe']+[flag for flag in ('--dark','--touch','--drag') if flag in sys.argv],env=runtime,text=True,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=(directory/'phone.log').open('w')) as phone, subprocess.Popen(['node','bridge.mjs','--pair'],env=env,text=True,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL) as app:
    try:
        signal.alarm(75)
        mount(1,'settings')
        for i in range(1 if '--quick' in sys.argv else 4):
            capture = i==0
            started=time.perf_counter_ns()
            event=request('Composer')['event']
            assert event.isdigit()
            send(app,event)
            page=mount(2,'composer')
            assert 'appeared Composer' in page['lifecycle']
            start=page['switch']
            for expected,name in ([] if '--navigation' in sys.argv else [(not start,'changed'),(start,'restored')]):
                started=time.perf_counter_ns()
                event=request('toggle')['event']
                assert event=='toggle '+str(expected).lower()
                send(app,event)
                mount(2,name,str(expected).lower())
            started=time.perf_counter_ns()
            pop=request('back')
            assert pop['event']=='back' and 'appeared Settings' in pop['lifecycle']
            send(app,'back')
            mount(1,'returned')
        if '--menu' in sys.argv:
            capture=True
            started=time.perf_counter_ns()
            send(app,request('Composer')['event'])
            mount(2,'before-menu')
            started=time.perf_counter_ns()
            assert 'ContextMenu' in request('menu',name='menu')['event']
            assert trace[-1]['state']['selected']==['Agent default']
            restored=False
            try:
                choose('50k tokens',1,'selected')
                fresh_read('50k tokens')
                started=time.perf_counter_ns()
                assert request('back')['event']=='back'
                send(app,'back')
                mount(1,'settings-after-choice')
                started=time.perf_counter_ns()
                send(app,request('Composer')['event'])
                mount(2,'reopened',selected='50k tokens')
                started=time.perf_counter_ns()
                assert 'ContextMenu' in request('menu',name='selected-menu')['event']
                assert trace[-1]['state']['selected']==['50k tokens'], trace[-1]
                choose('Agent default',0,'default')
                restored=True
            finally:
                if not restored:
                    # Recovery through the app only, never count as native evidence.
                    signal.alarm(25)
                    trace.append(dict(action='restore-via-bridge',ms=elapsed()))
                    send(app,'selection 0')
                    frame(app,2,selected='Agent default')
            fresh_read('Agent default')
    finally:
        signal.alarm(0)
        app.terminate()
        phone.terminate()
        (directory/'raw.json').write_text(json.dumps(trace,indent=2))
        print([round(t["ms"],2) for t in trace],flush=True)
        for path in directory.glob('*.caar'):
            subprocess.run([out/'composite',path.with_suffix('.png'),path],check=True,timeout=30)

# Check the actual output after compositing, including restoration.
def pixels(name):
    return (directory/(name+'.png')).read_bytes()

assert pixels('settings') == pixels('returned')
if '--navigation' not in sys.argv:
    assert pixels('composer') != pixels('changed')
    assert pixels('composer') == pixels('restored')
if '--menu' in sys.argv:
    assert pixels('menu') != pixels('before-menu')
    assert pixels('selected') != pixels('before-menu')
    assert pixels('selected') == pixels('reopened')
    assert pixels('before-menu') == pixels('default')
