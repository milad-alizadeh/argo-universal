"""One agent operation for both live apps and subsequent launches."""
import json, os, shutil, statistics, subprocess, sys, tempfile, uuid
from pathlib import Path
from time import perf_counter_ns as now
import menu

os.chdir(Path(__file__).resolve().parent.parent)
android=os.getenv('PROBE_ANDROID_STATE')=='1'
out=Path(tempfile.mkdtemp(dir='.local/matched',prefix='android-style-' if android else 'shared-style-'))
print(out,flush=True)
proc=subprocess.Popen([sys.executable,'device.py'],text=True,stdin=subprocess.PIPE,stdout=subprocess.PIPE,
                      env=dict(os.environ,PROBE_APPEARANCE='appearance-'+uuid.uuid4().hex))
a,b='argo','arena'
rows=[]

def call(op,app=None,error=None,**args):
    request=dict(op=op,app=app,**args)
    wire=json.dumps(request,separators=(',',':'))+'\n'
    start=now()
    proc.stdin.write(wire)
    proc.stdin.flush()
    reply=proc.stdout.readline()
    result=json.loads(reply)
    elapsed=(now()-start)/1e6
    row=dict(request=request,ms=elapsed,sent=len(wire.encode()),received=len(reply.encode()),result=result)
    if op=='logs': return result
    with (out/'raw.jsonl').open('a') as stream:
        print(json.dumps(row),file=stream)
    rows.append(row)
    assert result.get('error')==error,(request,result)
    return result

def shot(app,name):
    path=out/(name+'.png')
    shutil.copy(call('screenshot',app)['file'],path)
    return path.read_bytes()

def style(value,**args):
    return call('systemAppearance',value=value,**args)

def scheme(result,value):
    assert result['tree']['colorScheme']==['colorScheme',value],result
    return result

def choose(value):
    key='picker.appearance'
    return call('choose',a,target=key,value=value,full=True,until=dict(id=key,value=value.title()))

def trace(app,label,changes):
    logs=call('logs',app)['logs']
    events=[s for s in logs if s.startswith(('source Android appearanceChanged ','source AppCompat adapter mode ','source Appearance.js change ','source RCTAppearance '))]
    (out/(label+'.json')).write_text(json.dumps(events,indent=2))
    if android:
        assert not any(s.startswith('source RCTAppearance ') for s in events)
        assert [s.split()[-1] for s in events if s.startswith('source Android ')]==['dark']+changes,events
    else:
        assert not any(s.startswith('source Android ') for s in events)
        assert [s.split()[-1] for s in events if s.startswith('source RCTAppearance ')]==changes,events
    assert [s.split()[-1] for s in events if s.startswith('source Appearance.js ')]==changes,events

try:
    assert style('dark')['windows']=={}
    scheme(call('open',a),'dark')
    original=shot(a,'initial-dark')
    scheme(call('open',b),'dark')
    call('tap',b,target=menu.MENU,until=dict(id=menu.ROW,enabled=True))
    scheme(call('tap',b,target=menu.ROW,full=True,until=dict(id=menu.BACK,enabled=True)),'dark')
    locale=shot(b,'initial-arena')
    frames={n:call('inspect',n)['frame'] for n in (a,b)}
    style('light',at=frames|{b:frames[b]-1},error='stale frame')
    style('invalid',error='invalid system style')
    assert all(scheme(call('inspect',n),'dark')['frame']==frames[n] for n in frames)
    samples=[]
    sizes=[]
    for i in range(20):
        value='dark' if i%2 else 'light'
        r=style(value,at=frames)
        samples.append(rows[-1]['ms'])
        sizes.append(rows[-1]['received'])
        assert r['active']==b and r['style']==value
        for name,state in [(a,'background'),(b,'active')]:
            item=r['windows'][name]
            assert item['state']==state and item['changed'] and item['base']==frames[name]
            assert item['set']=={'colorScheme':['colorScheme',value]} and not item['remove'],item
            frames[name]=item['frame']
    duplicate=style('dark',at=frames)
    for name,item in duplicate['windows'].items():
        assert item['frame']==frames[name] and not item['changed'] and not item['set']
    assert shot(b,'final-arena')==locale
    scheme(call('open',a),'dark')
    assert shot(a,'return-dark')==original
    scheme(choose('light'),'light')
    forced=shot(a,'override-light')
    assert forced!=original
    for value in ('light','dark'):
        r=style(value)
        assert r['windows'][b]['changed'] and not r['windows'][a]['changed']
    trace(a,'argo',['light','dark']*10+['light'])
    trace(b,'arena',['light','dark']*11)
    call('close',a)
    assert scheme(call('open',a),'light')['tree']['appearance'][1]=='light'
    assert shot(a,'relaunch-light')==forced
    scheme(choose('system'),'dark')
    assert shot(a,'restored-dark')==original
    trace(a,'restored',['light','dark'])
    call('close',b)
    call('close',a)
    print('PASS',statistics.median(samples),sorted(samples)[18],min(sizes),max(sizes))
finally:
    proc.stdin.close()
    assert proc.wait(timeout=30)==0
