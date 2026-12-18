"""Drive two private apps across pause, resume, launch and dismissal."""
from pathlib import Path
import json, os, subprocess, sys, tempfile, time

os.chdir(Path(__file__).resolve().parent.parent)
out=Path(tempfile.mkdtemp(dir='.local/matched',prefix='shared-motion-'))
print(out,flush=True)
device=subprocess.Popen([sys.executable,'device.py'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
a,b='argo','arena'


def call(op,app=None,error=None,**args):
    request=dict(op=op,app=app,full=True,**args)
    wire=json.dumps(request,separators=(',',':'))
    start=time.perf_counter_ns()
    print(wire,file=device.stdin,flush=True)
    line=device.stdout.readline()
    result=json.loads(line)
    ms=(time.perf_counter_ns()-start)/1e6
    if op!='logs':
        with (out/'raw.jsonl').open('a') as stream:
            print(json.dumps(dict(request=request,reply=result,ms=ms,bytes=len(line.encode()))),file=stream)
    if result.get('error')!=error and app and op!='logs':
        print(call('logs',app).get('errors',[])[:8])
    assert result.get('error')==error,(request,result)
    return result


def trace(app):
    return [s for s in call('logs',app)['logs'] if s.startswith((
        'source initial motion','source AccessibilityInfo','source AppState.js',
        'source instant stack','source stackFrame','source StackRouter','source navigation state'))]


def verify(app,name,initial,changes):
    rows=trace(app)
    (out/f'{name}.json').write_text(json.dumps(rows,indent=2))
    assert [s for s in rows if s.startswith('source initial motion')]==['source initial motion '+initial]
    for source in ('AccessibilityInfoModule reduceMotionDidChange','AccessibilityInfo.js reduceMotionChanged'):
        assert [s.split()[-1] for s in rows if s.startswith('source '+source+' ')]==changes,rows


def resume(app,expected):
    start=len(trace(app))
    result=call('open',app)
    lines=[s for s in trace(app)[start:] if s.startswith(('source AppState.js','source AccessibilityInfo.js'))]
    events=['source AppState.js active']
    if expected: events.append('source AccessibilityInfo.js reduceMotionChanged '+expected)
    assert lines==events+['source AppState.js focus'],lines
    assert result['focused']
    return result['tree']


def navigate(app,reduced):
    start=len(trace(app))
    target,dest=('button.composer','picker.auto-compact') if app==a else ('button.menubutton','button.profilerow-languageregionscreen')
    push=call('tap',app,target=target,until=dict(id=dest,enabled=True))
    back=call('hardwareBack',app,at=push['frame'],until=dict(id=target,enabled=True))
    assert back['handled']
    rows=trace(app)[start:]
    assert sum(s.startswith('source instant stack') for s in rows)==(2 if reduced else 0)
    assert any(s.startswith('source stackFrame') for s in rows)!=reduced


def change(enabled,**kwargs):
    return call('reduceMotion',enabled=enabled,**kwargs).get('windows')


try:
    change(1,error='invalid motion setting')
    assert change(True)=={}
    settings=call('open',a)['tree']
    navigate(a,True)
    home=call('open',b)['tree']
    navigate(b,True)
    frames={app:call('inspect',app)['frame'] for app in (a,b)}
    change(False,at={**frames,a:-1},error='stale frame')
    assert not change(True,at=frames)[b]['changed']
    r=change(False)
    assert r[a]['deferred'] and r[a]['enabled'] and r[b]['changed']
    verify(a,'argo-hidden','true',[])
    assert resume(a,'false')==settings
    navigate(a,False)
    call('home')
    assert all(item['deferred'] for item in change(True).values())
    assert all(not item['deferred'] for item in change(False).values())
    assert resume(b,None)==home
    navigate(b,False)
    assert change(True)[a]['deferred']
    assert resume(a,'true')==settings
    navigate(a,True)
    verify(a,'argo','true',['false','true'])
    verify(b,'arena','true',['false','true'])
    call('close',a)
    assert call('open',a)['tree']==settings
    verify(a,'reopened','true',[])
    navigate(a,True)
    print('PASS')
finally:
    device.stdin.close()
    assert device.wait(timeout=20)==0
