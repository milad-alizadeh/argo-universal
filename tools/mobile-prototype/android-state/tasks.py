"""Measure root Back to a retained, paired Argo screen via the device protocol."""
import os,json,shutil,statistics,subprocess,sys,tempfile,time
from pathlib import Path

out=Path(tempfile.mkdtemp(dir='.local/matched',prefix='android-tasks-'))
print(out,flush=True)
device=subprocess.Popen([sys.executable,'device.py'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
a,b='argo','arena'
samples=[]
activity=os.getenv('PROBE_ARGO_ACTIVITY')=='1'

def call(op,app=None,error=None,**kw):
    request=dict(op=op,app=app,full=True,**kw)
    wire=json.dumps(request,separators=(',',':'))+'\n'
    start=time.perf_counter_ns()
    device.stdin.write(wire)
    device.stdin.flush()
    line=device.stdout.readline()
    result=json.loads(line)
    end=time.perf_counter_ns()
    ack=result.get('accepted_ns')
    if op!='logs':
        sample=dict(request=request,reply=result,start_ns=start,end_ns=end,ms=(end-start)/1e6,
                    bytes=len(line.encode()),ack_ms=(ack[0]-start)/1e6 if ack else None)
        samples.append(sample)
        with (out/'raw.jsonl').open('a') as stream:
            print(json.dumps(sample),file=stream)
    assert result.get('error')==error,(request,result)
    return result

def capture(app,name):
    args={'source':'androidWindow'} if app==b else {}
    path=out/(name+'.png')
    shutil.copy(call('screenshot',app,**args)['file'],path)
    return path.read_bytes()

def root_back(previous):
    before=call('inspect',b)
    assert before['tree']==home and before['focused']
    result=call('hardwareBack',b,at=before['frame'],until={'id':'button.menubutton'})
    assert result['defaultInvoked'] and result['moveTaskToBack'] and not result['handled']
    assert result['active']==previous and not result['focused'] and result['state']=='background'
    window=result['nextWindow']
    if previous:
        assert window['app']==previous and window['focused'] and window['state']=='active'
        assert window['tree']==composer and window['tree']==call('inspect',a)['tree']
    else:
        assert window is None
    hidden=call('inspect',b)
    assert hidden['state']=='background' and not hidden['focused'] and hidden['tree']==home
    call('hardwareBack',b,at=hidden['frame'],error='app is backgrounded')

try:
    settings=call('open',a)['tree']
    if activity:
        capture(a,'settings')
        frame=call('inspect',a)['frame']
        call('fontScale',a,at=frame-1,value=1.25,error='stale frame')
        call('fontScale',a,at=frame,value=3,error='invalid Activity scale')
        for scale,changes in [(1,0),(1.5,1),(1.5,0),(2,1),(1,1)]:
            r=call('fontScale',a,at=frame,value=scale)
            assert r['changes']==changes and r['window']==r['screen']==dict(width=393,height=760,scale=2,fontScale=scale),r
    composer=call('tap',a,target='button.composer',until={'id':'switch.follow-up-suggestions','enabled':True})['tree']
    assert composer['screen'][1]=='Composer'
    original=capture(a,'composer')
    home=call('open',b)['tree']
    assert 'button.menubutton' in home
    arena_pixels=capture(b,'arena')
    for i in range(5):
        if i: assert call('open',b)['tree']==home
        if not i:
            frame=call('inspect',b)['frame']
            call('hardwareBack',b,at=frame-1,until={'id':'button.menubutton'},error='stale frame')
            cancelled=call('hardwareBack',b,at=frame,cancel=True)
            assert cancelled['cancelled'] and cancelled['active']==b
        root_back(a)
        if not i: assert original==capture(a,'returned')
    assert call('hardwareBack',a,at=call('inspect',a)['frame'],until={'id':'button.composer'})['tree']==settings
    if activity:
        frame=call('inspect',a)['frame']
        assert call('hardwareBack',a,at=frame,cancel=True)['cancelled']
        result=call('hardwareBack',a,at=frame,until={'id':'button.composer'})
        assert result['moveTaskToBack'] and result['active'] is None
        assert call('open',a)['tree']==settings
        lines=[s for s in call('logs',a)['logs'] if s.startswith(('source Activity.','source Argo Activity','source Platform.android','source Expo.register','source Expo splash','source MainActivity','source Dimensions ','source DeviceEventManagerModule','source BackHandler.android','source encrypted','source apps/universal-app/','source tools/mobile-prototype/.local/argo-'))]
        (out/'argo.json').write_text(json.dumps(lines,indent=2))
        order=['source Activity.lifecycle create','source Activity.lifecycle resume',
               'source Expo splash blocked','source Argo Activity app.argo.dev.MainActivity expo.modules.ReactActivityDelegateWrapper main',
               'source Platform.android android 36 16','source Expo.registerRootComponent main','source Expo splash released']
        assert [s for s in lines if s in order][:len(order)]==order
        assert lines.count('source Expo.registerRootComponent main')==1
        for file in ['index.js','src/app/_layout.tsx','src/lib/font-scale-watch.native.ts','src/navigation/root-navigation-host.tsx']:
            assert any(s.endswith('apps/universal-app/'+file) for s in lines),file
        assert lines.count('source Activity.moveTaskToBack 1')==1
        assert len([s for s in lines if s.startswith('source Dimensions fontScale')])==5
        assert [float(s.split()[-1]) for s in lines if s.startswith('source BackHandler.android ')]==[float(s.split()[-1]) for s in lines if s.startswith('source DeviceEventManagerModule hardwareBackPress ')]
    # Home clears the return order without killing retained processes.
    call('home')
    assert call('open',b)['tree']==home
    assert arena_pixels==capture(b,'resumed')
    root_back(None)
    assert call('list')['apps']=={a:'background',b:'background'}
    assert call('open',a)['tree']==settings
    assert call('open',b)['tree']==home
    call('close',a)
    root_back(None)
    assert call('list')['apps']=={a:'stopped',b:'background'}
    trace=[s for s in call('logs',b)['logs'] if s.startswith(('source Activity.','source PhoneWindow','source AppState.js','source Android appState','source DeviceEventManagerModule','source BackHandler.android','source MainActivity.'))]
    (out/'arena.json').write_text(json.dumps(trace,indent=2))
    order=[s.removeprefix('source Activity.') for s in trace if s.startswith(('source Activity.lifecycle ','source Activity.onWindowFocusChanged '))]
    assert order==['lifecycle resume','onWindowFocusChanged true','onWindowFocusChanged false','lifecycle pause']*7,order
    assert sum(s.startswith('source MainActivity.getLaunchOptions') for s in trace)==1
    assert [s.split()[-1] for s in trace if s.startswith('source Activity.moveTaskToBack')]==list('1234567')
    assert [s.split()[-1] for s in trace if s.startswith('source AppState.js ')]==['blur','background','active','focus']*6+['blur','background']
    returns=[(x,y) for x,y in zip(samples,samples[1:]) if y['reply'].get('nextWindow')]
    assert len(returns)==5 and all(x['request']['op']=='inspect' for x,y in returns)
    for name,values in [('observe_to_return_ms',[(y['end_ns']-x['start_ns'])/1e6 for x,y in returns])]+[(k,[y[k] for x,y in returns]) for k in ('ack_ms','ms','bytes')]:
        print(name,statistics.median(values),values)
    print('PASS tasks')
finally:
    device.stdin.close()
    assert device.wait(timeout=20)==0
