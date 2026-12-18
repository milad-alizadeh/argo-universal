"""Local two-app test of Android RN AppState in the hybrid host."""
import json,os,subprocess,sys,tempfile
from pathlib import Path
from time import perf_counter_ns as now

os.chdir(Path(__file__).resolve().parent.parent)
assert os.environ.get('PROBE_ANDROID_STATE')=='1'
out=Path(tempfile.mkdtemp(dir='.local/matched',prefix='android-state-'))
print(out,flush=True)
device=subprocess.Popen([sys.executable,'device.py'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
a,b='argo','arena'
expected={a:[],b:[]}


def call(app,op,error=None,**args):
    req=dict(op=op,app=app,full=True,**args)
    wire=json.dumps(req,separators=(',',':'))
    t=now()
    print(wire,file=device.stdin,flush=True)
    line=device.stdout.readline()
    r=json.loads(line)
    end=now()
    ack=r.get('accepted_ns')
    sample=dict(request=req,wall_ms=(end-t)/1e6,bytes=len(line.encode()),
                ack_ms=(ack[0]-t)/1e6 if ack else None,frame=r.get('frame'),
                handled=r.get('handled'),defaultInvoked=r.get('defaultInvoked'),screen=r.get('tree',{}).get('screen'),state=r.get('state'),focused=r.get('focused'),error=r.get('error'))
    with (out/'samples.jsonl').open('a') as f:
        print(json.dumps(sample),file=f)
    if r.get('error')!=error and op!='logs':
        log=call(app,'logs')
        print(log['errors'][-5:],log['logs'][-6:])
    assert r.get('error')==error,sample
    return r


def resume(name,other,tree):
    r=call(name,'open')
    assert r['focused'] and r['state']=='active' and r['tree']==tree
    expected[other].extend(['blur','background'])
    expected[name].extend(['active','focus'])


def check_blur(name,target):
    r=call(name,'windowFocus',focused=False)
    assert not r['focused'] and r['state']=='active'
    denied=call(name,'windowFocus',focused=False)
    assert 'accepted_ns' not in denied
    call(name,'tap',target=target,error='window has no focus')
    call(name,'hardwareBack',at=r['frame'],until={'id':target},error='window has no focus')
    visible=call(name,'windowFocus',focused=True)
    assert visible['focused'] and visible['state']=='active'
    assert visible['frame']==r['frame']
    expected[name].extend(['blur','focus'])


try:
    composer='button.composer'
    argo=call(a,'open')['tree']
    assert composer in argo
    check_blur(a,composer)
    call(a,'memoryWarning',error='iOS notification unavailable')
    arena=call(b,'open')['tree']
    expected[a].extend(['blur','background'])
    menu='button.menubutton'
    assert menu in arena
    check_blur(b,menu)
    call(a,'windowFocus',focused=True,error='app is backgrounded')
    call(a,'hardwareBack',error='app is backgrounded')
    for _ in range(3):
        resume(a,b,argo)
        resume(b,a,arena)
    def back(app,dest,root=False):
        before=call(app,'inspect')
        args=dict(at=before['frame'],until={'id':dest,'enabled':True})
        r=call(app,'hardwareBack',**args)
        assert r['handled']==(not root) and r['defaultInvoked']==root
        if root:
            assert call(app,'inspect')['tree']==before['tree']
        return r
    row='button.profilerow-languageregionscreen'
    for _ in range(3):
        call(b,'tap',target=menu,until={'id':row,'enabled':True})
        call(b,'tap',target=row,until={'id':'screen','value':'LanguageRegionScreen'})
        assert back(b,row)['tree']['screen'][1]=='ProfileScreen'
        assert back(b,menu)['tree']==arena
    root=back(b,menu,True)
    if os.getenv('PROBE_ANDROID_NAVIGATION')=='1':
        assert root['moveTaskToBack'] and root['active']==a and root['state']=='background'
        assert root['nextWindow']['tree']==argo and root['nextWindow']['focused']
        expected[b].extend(['blur','background'])
        expected[a].extend(['active','focus'])
    else:
        resume(a,b,argo)
    call(a,'hardwareBack',at=-1,until={'id':composer},error='stale frame')
    for _ in range(3):
        call(a,'tap',target=composer,until={'id':'switch.follow-up-suggestions','enabled':True})
        assert back(a,composer)['tree']==argo
    back(a,composer,True)
    for app in [a,b]:
        logs=call(app,'logs')['logs']
        trace=[s for s in logs if s.startswith(('source PhoneWindow ','source Activity.','source Android ViewTreeFocus ','source Android appState','source AppState.js ',
            'source JSTouchDispatcher ','source TouchTargetHelper ','source Android responder presses ',
            'source DeviceEventManagerModule ','source BackHandler.android ','source RCTAppState ','source Argo foreground ','source encrypted resume ',
            'source offline arena ','source StackRouter ','source navigation state '))]
        (out/(app+'.json')).write_text(json.dumps(trace,indent=2))
        assert not any(s.startswith('source RCTAppState ') for s in trace)
        if app==b and os.getenv('PROBE_ANDROID_NAVIGATION')=='1':
            assert trace.count('source Activity.moveTaskToBack 1')==1
            assert trace.count('source Activity.Back tracked=true cancelled=false handled=true requests=1')==7
        stamps=lambda name:[float(s.split()[-1]) for s in trace if s.startswith('source '+name+' ')]
        assert stamps('DeviceEventManagerModule')==stamps('BackHandler.android')
        assert len(stamps('BackHandler.android'))==(4 if app==a else 7)
        for source in ('Android','AppState.js'):
            prefix='source Android appState' if source=='Android' else 'source AppState.js '
            events=[s.split()[-1] for s in trace if s.startswith(prefix)]
            assert events==expected[app],(events,expected[app])
        if app==a:
            assert trace.count('source encrypted resume system.info open')==4
        else:
            assert [s.split()[-1] for s in trace if s.startswith('source Activity.lifecycle ')]==['resume','pause']*4
            focus=['true']+['true' if e=='focus' else 'false' for e in expected[b] if e in ('focus','blur')]
            for prefix in ('source Activity.onWindowFocusChanged ','source Android ViewTreeFocus '):
                assert [s.split()[-1] for s in trace if s.startswith(prefix)]==focus
            windows=[s.split() for s in trace if s.startswith('source PhoneWindow ')]
            assert [w[4] for w in windows]==focus
            assert all(w[2:4]==['com.android.internal.policy.DecorView','786x1520'] for w in windows)
            assert trace.count('source offline arena session check')==3
            if os.environ.get('PROBE_ANDROID_NAVIGATION')=='1':
                assert all(int(w[5])>0 for w in windows[1:])
                assert [s.split()[-1] for s in trace if s.startswith('source Activity.dispatchTouchEvent ')]==['0','1']*6
                assert trace.count('source Android responder presses touchEnd 1')==6
                assert len([s for s in trace if s.startswith('source JSTouchDispatcher ')])==12
    print('PASS')
finally:
    device.stdin.close()
    assert device.wait(timeout=20)==0
