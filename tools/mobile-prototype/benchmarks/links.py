"""Dispatch the same private incoming URL from stopped, hidden and active states."""
import json, os, shutil, statistics, subprocess, sys, tempfile
from pathlib import Path
from time import perf_counter_ns as now
import menu

os.chdir(Path(__file__).resolve().parent.parent)
out=Path(tempfile.mkdtemp(dir='.local/matched',prefix='launch-links-'))
print(out,flush=True)
proc=subprocess.Popen([sys.executable,'device.py'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
a,b='argo','arena'
android=os.getenv('PROBE_ANDROID_STATE')=='1'
url='argo:///settings/composer'
times={key:[] for key in ('initial','resume','active')}

def call(op,app=a,error=None,**args):
    req=dict(op=op,app=app,full=True,**args)
    wire=json.dumps(req,separators=(',',':'))+'\n'
    start=now()
    proc.stdin.write(wire)
    proc.stdin.flush()
    data=proc.stdout.readline()
    r=json.loads(data)
    elapsed=(now()-start)/1e6
    if op!='logs':
        with (out/'raw.jsonl').open('a') as stream:
            print(json.dumps(dict(request=req,reply=r,ms=elapsed,sent=len(wire.encode()),received=len(data.encode()))),file=stream)
    assert r.get('error')==error,(req,r)
    if 'delivery' in r: times[r['delivery']].append(elapsed)
    return r

def capture(app,name):
    file=out/(name+'.png')
    shutil.copy(call('screenshot',app)['file'],file)
    return file.read_bytes()

def reject(**args):
    reply=call('openURL',**args)
    assert reply['active']==b

try:
    call('open',b)
    call('tap',b,target=menu.MENU,until=dict(id=menu.ROW,enabled=True))
    language=call('tap',b,target=menu.ROW,until=dict(id=menu.BACK,enabled=True))['tree']
    assert language['screen'][1]==menu.LOCALE
    image=capture(b,'language')
    for i in range(3):
        reject(url=url+'?extra=1',error='unsupported local URL')
        reject(url=url,at=1,error='stale frame')
        assert call('list')['apps']=={a:'stopped',b:'active'}
        for mode in times:
            if mode=='resume':
                assert call('open',b)['tree']==language
                hidden=call('inspect')
                assert hidden['state']=='background'
                reject(url=url,at=hidden['frame']-1,error='stale frame')
            r=call('openURL',url=url)
            assert r['delivery']==mode and r['active']==a
            assert r['tree']['screen'][1]=='Composer' and 'back' in r['tree']
            if i==0:
                pixels=capture(a,mode)
                if mode=='initial': reference=pixels
                assert pixels==reference
            call('openURL',url=url,error='requires paired Settings')
            home=call('hardwareBack' if android else 'back',at=r['frame'],until=dict(id='button.composer',enabled=True))
            if android: assert home['handled'] and not home['defaultInvoked']
            assert home['tree']['screen'][1]=='Settings' and 'back' not in home['tree']
            if i==0 and mode=='initial':capture(a,'back')
        log=call('logs')
        assert not log['errors'],log['errors']
        trace=[line for line in log['logs'] if line.startswith(('source IntentModule','source DeviceEventManagerModule','source BackHandler.android','source RCTLinkingManager','source Linking.js','source redirectSystemPath','source AppState.js','source encrypted','source stack ','source stackFrame ','source native initial','source native callback ','source navigation push','source StackRouter','source Expo Button'))]
        (out/f'trace-{i}.json').write_text(json.dumps(trace,indent=2))
        delivery=[line for line in trace if line.startswith(('source IntentModule','source DeviceEventManagerModule url','source RCTLinkingManager','source Linking.js','source redirectSystemPath','source AppState.js'))]
        def expected(kind):
            source=('IntentModule' if kind=='initial' else 'DeviceEventManagerModule') if android else 'RCTLinkingManager'
            return [f'source {source} {kind} {url}',f'source Linking.js {kind} {url}','source redirectSystemPath /settings/composer']
        states=['blur','background','active','focus'] if android else ['inactive','background','active']
        assert delivery==expected('initial')+['source AppState.js '+s for s in states]+expected('url')*2,delivery
        if android:
            assert sum(s.startswith('source BackHandler.android ') for s in trace)==3
        assert trace.count('source encrypted resume system.info open')==1
        assert sum('StackRouter NAVIGATE' in line for line in trace)==3
        assert sum('StackRouter GO_BACK' in line for line in trace)==3
        assert sum(line.endswith(' Settled') for line in trace)==6
        startup=trace[:trace.index('source StackRouter GO_BACK index')]
        first=[line.split()[3:] for line in startup if line.startswith('source stack ')]
        assert [kind for tag,kind in first]==['WillAppear','Appear','Settled'],first
        assert len(set(tag for tag,kind in first))==1
        assert not any(line.startswith('source stackFrame') for line in startup)
        assert sum('source native initial depth 2' in line for line in startup)==1
        popped=next(line.split()[3] for line in trace if line.endswith(' Dismiss'))
        assert first[0][0]==popped
        callbacks=[line.split()[3:] for line in startup if line.startswith('source native callback ')]
        assert callbacks==first[:2],callbacks
        root=next(line.split()[3] for line in trace if line.endswith(' WillAppear') and line.split()[3]!=popped)
        assert root!=popped and any(line.endswith(root+' Appear') for line in trace)
        assert sum('source navigation push animated 1' in line for line in trace)==2
        assert not any('Expo Button' in line for line in trace)
        call('close')
        assert call('open',b)['tree']==language
        assert capture(b,'language-'+str(i))==image
    for mode,values in times.items():print(mode,values,statistics.median(values))
    print('PASS')
finally:
    proc.stdin.close()
    assert proc.wait(timeout=30)==0
