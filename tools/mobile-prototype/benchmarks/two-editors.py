"""Local Argo Enter Code and Arena guest Search with both editors retained."""
import json, os, shutil, subprocess, sys, tempfile
from pathlib import Path
from time import perf_counter_ns as now

os.chdir(Path(__file__).resolve().parent.parent)
assert Path(os.environ['PROBE_SOURCE'],'revision').read_text().strip()=='1dd85ba48ed250626aad988ad9d94e4f1f8be156'
arena_root=Path(os.environ.get('ARENA_ROOT','/Users/milad/Developer/arena-mobile'))
# A pinned archive is named for its revision; a checkout answers for itself.
arena_revision=arena_root.name[6:] if not (arena_root/'.git').exists() else subprocess.check_output(['git','-C',str(arena_root),'rev-parse','HEAD'],text=True).strip()
assert arena_revision=='9c9ad6c309e8f1de3b715aac35f9fa909c5b23e3'
out=Path(tempfile.mkdtemp(dir='.local/matched',prefix='editors-'))
print(out,flush=True)
p=subprocess.Popen([sys.executable,'device.py'],env=dict(os.environ,PROBE_FIRST_SCREEN='1',PROBE_EXPO_ADDRESS='1'),
    stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
a,b='argo','arena'
touch=os.getenv('PROBE_TOUCH','1')=='1' and os.getenv('PROBE_ANDROID_STATE')!='1'
history=os.getenv('PROBE_HISTORY')=='1'
replay=os.getenv('PROBE_KEYBOARD_FRAMES')=='1'
shown=dict(screenX=0,screenY=460,width=393,height=300)
hidden_frame=dict(screenX=0,screenY=760,width=393,height=0)

def call(app,op,error=None,**args):
    check_inset=replay and app==b and not error and (op in ('restoreKeyboard','dismissKeyboard') or
        (op=='open' and (out/'search.png').exists()) or args.get('target')=='button.homescreen-searchboxbutton')
    if check_inset:
        padding='0' if op=='dismissKeyboard' else '300'
        args['until']={'all':[args.get('until',{}),{'id':'keyboardInset','value':padding}]}
    req=dict(app=app,op=op,full=True,**args)
    wire=json.dumps(req,separators=(',',':'))
    start=now()
    print(wire,file=p.stdin,flush=True)
    raw=p.stdout.readline()
    r=json.loads(raw)
    elapsed=(now()-start)/1e6
    if op!='logs':
        with (out/'raw.jsonl').open('a') as f:
            print(json.dumps(dict(request=req,result=r,wall_ms=elapsed,bytes=len(raw.encode()))),file=f)
        if r.get('error')!=error:
            logs=call(app,'logs')
            print(logs.get('errors',[])[-8:],logs.get('logs',[])[-9:])
            raise RuntimeError((req,r))
    if check_inset:
        inset=r['tree']['keyboardInset']
        assert inset[1]==padding,inset
        if padding=='300':
            assert int(inset[2])+int(inset[3])==shown['screenY'],inset
    if error is None and op in ('keyboard','dismissKeyboard','restoreKeyboard'):
        k=r if op=='keyboard' else r['keyboard']
        visible=replay and k['focus']!='none'
        assert k['reportedVisible']==visible and k['metrics']==(shown if visible else None),k
        assert k['softKeyboard']==('frame-replay' if replay else 'unsupported')
    return r

def shot(app,label):
    shutil.copy(call(app,'screenshot')['file'],out/(label+'.png'))

def owner(app,expected):
    r=call(app,'keyboard')
    assert r['focus']==expected,r
    assert r['registered']==({'address':True,'code':True} if app==a else {'search':True}),r

def hidden(app):
    if app==b:
        call(b,'edit',target='search',start=0,length=1,text='X',error='app is backgrounded')
    for op in ['keyboard','dismissKeyboard','restoreKeyboard','type','return']:
        call(app,op,error='app is backgrounded',target='address' if app==a else 'search',text='hidden')

def caret():
    r=call(b,'selection',target='search')
    assert r['selection']==[2,0] and r['tree']['search'][2]=='Rékie 🏀',r

try:
    call(a,'open')
    call(a,'tap',target='button.enter-code-instead',until={'id':'focus','value':'code'})
    call(a,'type',target='code',text='23')
    argo=call(a,'type',target='address',text='127.0.0.1:4101')['tree']
    owner(a,'address')
    assert call(a,'selection',target='address')['selection']==[14,0]
    shot(a,'address')
    call(b,'open')
    hidden(a)
    call(b,'tap',target='button.homescreen-searchboxbutton',until={'id':'focus','value':'search'})
    owner(b,'search')
    if replay:
        call(b,'keyboard',at=0,error='stale frame')
        call(b,'dismissKeyboard',at=0,error='stale frame')
        owner(b,'search')
    call(b,'edit',target='search',start=0,length=0,text='Rookie 🏀')
    arena=call(b,'edit',target='search',start=1,length=2,text='é')['tree']
    caret()
    shot(b,'search')
    for _ in range(5):
        assert call(a,'open')['tree']==argo
        hidden(b)
        owner(a,'address')
        assert call(a,'selection',target='address')['selection']==[14,0]
        call(a,'dismissKeyboard')
        assert call(a,'restoreKeyboard')['tree']==argo
        assert call(a,'selection',target='address')['selection']==[14,0]
        assert call(b,'open')['tree']==arena
        hidden(a)
        owner(b,'search')
        caret()
        call(b,'dismissKeyboard')
        if replay and not (out/'dismissed.png').exists(): shot(b,'dismissed')
        call(b,'edit',target='search',start=0,length=1,text='X',error='Search has no focus')
        assert call(b,'restoreKeyboard')['tree']==arena
        caret()
    shot(b,'search-return')
    if history:
        key='button.historylistitem-delete-'
        assert all(key+term in arena for term in ['rookie','basketball','local'])
        if touch:
            before=call(b,'inspect')
            call(b,'cancelTouch',target=key+'basketball',at=0,error='stale frame')
            cancelled=call(b,'cancelTouch',target=key+'basketball',at=before['frame'])
            assert cancelled['frame']==before['frame'] and cancelled['tree']==arena
            assert not any(s.startswith('source local history') for s in call(b,'logs')['logs'])
            caret()
            shot(b,'cancelled')
            assert (out/'cancelled.png').read_bytes()==(out/'search.png').read_bytes()
        result=call(b,'tap',target=key+'basketball',until={'id':key+'local','enabled':True})['tree']
        assert key+'basketball' not in result and key+'rookie' in result
        shot(b,'deleted')
        caret()
        assert 'source local history ["rookie","local"]' in call(b,'logs')['logs']
        call(b,'dismissKeyboard')
        restored=call(b,'restoreKeyboard')['tree']
        assert restored==result
        shot(b,'deleted-return')
        assert (out/'deleted.png').read_bytes()!=(out/'search.png').read_bytes()
        assert result[key+'local'][3]==arena[key+'basketball'][3]
    call(b,'tap',target='button.search-history-modal-background-dismiss',until={'id':'button.homescreen-searchboxbutton','enabled':True})
    assert call(b,'keyboard')['registered']=={'search':False}
    assert call(a,'open')['tree']==argo
    assert call(a,'selection',target='address')['selection']==[14,0]
    shot(a,'address-return')
    assert call(a,'return',target='address')['tree']==argo
    for name in [a,b]:
        logs=call(name,'logs')['logs']
        if name==b and os.getenv('PROBE_PHASES'):
            (out/'phases.txt').write_text('\n'.join(s for s in logs if s.startswith('timing ')))
        events=[s for s in logs if s.startswith(('source TouchEventEmitter','source Pressability','source Fabric responder','source local history','source pending LayoutAnimation','source RCTKeyboardObserver','source AppState.js','source RCTAppState','source keyboard','source Expo TextField','source RN field','source Fabric event'))]
        (out/(name+'.json')).write_text(json.dumps(events,indent=2))
        frames=[s.split(' ',3)[2:] for s in events if s.startswith('source RCTKeyboardObserver ')]
        assert bool(frames)==replay
        if replay:
            assert len(frames)%4==0 and len(frames)>=88,len(frames)
            for i,(event,body) in enumerate(frames):
                visible=i%8<4
                suffix='Show' if visible else 'Hide'
                assert event==['keyboardWillChangeFrame','keyboardWill'+suffix,'keyboardDidChangeFrame','keyboardDid'+suffix][i%4]
                assert json.loads(body)==dict(startCoordinates=hidden_frame if visible else shown,
                    endCoordinates=shown if visible else hidden_frame,duration=250,easing='keyboard',isEventFromThisApp=True)
        expected=['inactive','background','active']*6
        if name==b: expected.pop()
        for source in ('source AppState.js ','source RCTAppState '):
            assert [s[len(source):] for s in events if s.startswith(source)]==expected
        if name==b:
            if touch and history:
                signals=[s.split()[2] for s in events if s.startswith('source Pressability ')]
                assert signals.count('RESPONDER_GRANT')==4 and signals.count('RESPONDER_RELEASE')==3 and signals.count('RESPONDER_TERMINATED')==1,signals
                pairs=[json.loads(s.split(' ',2)[-1]) for s in events if s.startswith('source TouchEventEmitter ')]
                assert [e[1][0] for e in pairs]==['touchEnd','touchCancel','touchEnd','touchEnd']
                assert pairs[1][0][1]['target']==pairs[2][0][1]['target']
                for start,end in pairs:
                    assert start[0]=='touchStart' and start[1]['timestamp']<=end[1]['timestamp']
                    assert start[1]['targetTouches']==start[1]['touches'] and not end[1]['targetTouches']
                assert sum(s.startswith('source local history') for s in events)==1
            if replay:
                assert sum(e.startswith('source Fabric event topLayout ') for e in events)==1
                animations=[json.loads(e.split(' ',3)[3]) for e in events if e.startswith('source pending LayoutAnimation ')]
                assert len(animations)==11+int(history) and all(v=={'duration':250,'update':{'type':'keyboard','duration':250}} for v in animations),animations
            assert events.count('source RN field begin')==events.count('source RN field end')==6+int(history)
            assert events.count('source RN field change')==2
            assert events.count('source keyboard command blurSearch')==5+int(history)
        assert events.count('source keyboard command '+('focusAddress' if name==a else 'focusSearch'))==5+int(name==b and history)
    for name in ['address','search']+(['deleted'] if history else []):
        assert (out/(name+'.png')).read_bytes()==(out/(name+'-return.png')).read_bytes(),name
    print('PASS')
finally:
    p.stdin.close()
    assert p.wait(timeout=25)==0
