"""Compare the same routes with the private transition scale at zero and one."""
import json, os, shutil, subprocess, sys, tempfile
from pathlib import Path
from time import perf_counter_ns as now

os.chdir(Path(__file__).resolve().parent.parent)
out=Path(tempfile.mkdtemp(dir='.local/matched',prefix='android-motion-'))
print(out,flush=True)
device=subprocess.Popen([sys.executable,'device.py'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
cycles=10
routes={'argo':('button.composer','picker.auto-compact'),
        'arena':('button.menubutton','button.profilerow-languageregionscreen')}


def call(op,**args):
    req=dict(app=app,op=op,full=True,**args)
    wire=json.dumps(req,separators=(',',':'))
    start=now()
    print(wire,file=device.stdin,flush=True)
    line=device.stdout.readline()
    r=json.loads(line)
    end=now()
    if op!='logs':
        ack=r.get('accepted_ns')
        with (out/'raw.jsonl').open('a') as f:
            print(json.dumps(dict(request=req,wall_ms=(end-start)/1e6,received=len(line.encode()),
                  ack_ms=(ack[0]-start)/1e6 if ack else None,frame=r.get('frame'),error=r.get('error'),
                  screen=r.get('tree',{}).get('screen'),reduced=reduced)),file=f)
    if 'error' in r and op!='logs':
        log=call('logs')
        print(log.get('errors',[])[:12],log.get('logs',[])[-12:])
    assert 'error' not in r,r
    return r


def check(app,root,child):
    global reduced
    home=call('open')['tree']
    assert root in home
    for reduced in (True,False):
        before=call('inspect')['frame']
        for changed in (True,False):
            reply=call('reduceMotion',at=before,enabled=reduced)
            assert reply['enabled']==reduced and reply['changed']==changed
        start=len(call('logs')['logs'])
        for i in range(cycles):
            pushed=call('tap',target=root,until=dict(id=child,enabled=True))
            assert 'transition' not in pushed['tree']
            if i==0:
                shutil.copy(call('screenshot')['file'],out/f'{app}-{reduced}.png')
            returned=call('hardwareBack',at=pushed['frame'],until=dict(id=root,enabled=True))
            assert returned['handled'] and returned['tree']==home
        trace=call('logs')['logs']
        (out/f'{app}-{reduced}.json').write_text(json.dumps(trace,indent=2))
        segment=trace[start:]
        frames=[s for s in segment if s.startswith('source stackFrame ')]
        immediate=[s for s in segment if s.startswith('source instant stack ')]
        callbacks=[s.split()[-1] for s in segment if s.startswith('source native callback ')]
        print(app,reduced,len(frames),len(immediate),len(callbacks),flush=True)
        assert callbacks==['WillDisappear','WillAppear','Disappear','Appear']*(2*cycles),callbacks
        assert sum(s.endswith(' Settled') for s in segment)==2*cycles
        assert len(immediate)==(2*cycles if reduced else 0)
        assert (not frames) if reduced else len(frames)>=2*cycles
        for source in ('AccessibilityInfoModule reduceMotionDidChange','AccessibilityInfo.js reduceMotionChanged'):
            values=[s.split()[-1] for s in trace if s.startswith('source '+source+' ')]
            assert values==(['true'] if reduced else ['true','false']),values
    assert (out/f'{app}-True.png').read_bytes()==(out/f'{app}-False.png').read_bytes()


try:
    for app,(root,child) in routes.items():
        reduced=False
        check(app,root,child)
    for app in routes:
        root,child=routes[app]
        snapshot=call('open')
        assert snapshot['focused'] and root in snapshot['tree']
        assert not call('reduceMotion',at=snapshot['frame'],enabled=False)['changed']
    print('PASS')
finally:
    device.stdin.close()
    assert device.wait(timeout=20)==0
