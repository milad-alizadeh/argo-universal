"""Retain offline Arena Search across paired Argo Settings visits."""
from pathlib import Path
import shutil, json, os, subprocess, sys, tempfile, time

os.chdir(Path(__file__).resolve().parent.parent)
out=Path(tempfile.mkdtemp(dir='.local/matched',prefix='android-text-'))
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
            print(json.dumps(dict(request=request,reply=result,start_ns=start,ms=ms,bytes=len(line.encode()))),file=stream)
    if result.get('error')!=error and app and op!='logs':
        print(call('logs',app).get('errors',[])[-10:])
    assert result.get('error')==error,(request,result)
    return result


def check(value,position):
    r=call('selection',b,target='search')
    assert r['selection']==[position,0] and r['tree']['search'][2]==value,r

native=os.getenv('PROBE_LAYOUTLIB')=='1'
def field(value,start,end):
    reply=call('accessibility',b,target='search')
    node,=reply['elements']
    assert node['class']=='android.widget.EditText' and node['editable'] and node['enabled'] and node['focused'],node
    assert node['text']==value and node['selection']==[start,end],node
    assert node['hint']==(start==-1) and node['canSelect']==(start!=-1),node
    x,y,right,bottom=node['screenBoundsPx']
    assert node['visible'] and 0<x<right<=786 and 0<y<bottom<=1520,node
    return reply['frame']

shown={'all':[dict(id='focus',value='search'),dict(id='keyboardInset',value='304')]}
try:
    settings=call('open',a)['tree']
    assert 'button.composer' in settings
    call('open',b)
    if native: call('accessibility',b,target='search',error='Android field unavailable')
    call('tap',b,target='button.homescreen-searchboxbutton',until=shown)
    assert call('keyboard',b)['reportedVisible']
    if native:
        field('Search',-1,-1)
        call('accessibility',b,target='search',at=0,error='stale frame')
    if os.getenv('PROBE_DIALOG')=='1':
        import dialog
        dialog.exercise(call,out,settings,shown)
        print('PASS dialog')
        sys.exit(0)
    if os.getenv('PROBE_COMPOSITION')=='1':
        import composition
        composition.exercise(call,out,settings,shown)
        print('PASS composition')
        sys.exit(0)
    call('selection',b,target='search',at=0,error='stale frame')
    call('edit',b,target='search',at=0,start=0,length=0,text='x',error='stale frame')
    call('edit',b,target='search',start=0,length=0,text='Rookie 🏀')
    check('Rookie 🏀',9)
    call('edit',b,target='search',start=8,length=0,text='x',error='split surrogate pair')
    check('Rookie 🏀',9)
    call('edit',b,target='search',start=1,length=2,text='é')
    check('Rékie 🏀',2)
    def select(start,length,error=None,**driver):
        r=call('selectRange',b,target='search',start=start,length=length,error=error,**driver)
        if not error:
            assert r['selection']==[start,length] and r['tree']['search'][2]=='Rékie 🏀'
    select(7,0,'split composed character')
    select(6,3,'range outside text')
    call('selectRange',b,target='search',at=0,start=1,length=2,error='stale frame')
    if native:
        frame=field('Rékie 🏀',2,2)
        select(6,2,via='accessibility',at=frame)
        field('Rékie 🏀',6,8)
    else:
        select(6,2)
    select(6,2)
    shutil.copy(call('screenshot',b)['file'],out/'before.png')
    if os.getenv('PROBE_HELD')=='1':
        import hold
        hold.exercise(call,out,settings,shown)
        print('PASS held pointer')
        sys.exit(0)
    for i in range(5):
        assert call('open',a)['tree']==settings
        if native: call('accessibility',b,target='search',error='app is backgrounded')
        call('type',b,target='search',text='hidden',error='app is backgrounded')
        call('open',b,until=shown)
        assert call('selection',b,target='search')['selection']==[6,2]
        if native: field('Rékie 🏀',6,8)
    shutil.copy(call('screenshot',b)['file'],out/'return.png')
    select(2,0,via='accessibility' if native else 'editor')
    if native:
        frame=field('Rékie 🏀',2,2)
        node,=call('accessibility',b,target='search')['elements']
        left,top,right,bottom=node['screenBoundsPx']
        def touch(x,**kw):
            return call('fieldTouch',b,target='search',xPx=x,yPx=(top+bottom)//2,**kw)
        touch(left+1,at=0,error='stale frame')
        touch(left-1,at=frame,error='selection rejected')
        assert touch(left+1,cancel=True)['selection']==[2,0]
        for position,x in [(0,left+1),(8,right-1)]:
            result=touch(x)
            assert result['selection']==[position,0],result
            field('Rékie 🏀',position,position)
    call('edit',b,target='search',start=1,length=1,text='o')
    check('Rokie 🏀',2)
    call('edit',b,target='search',start=0,length=8,text='')
    check('',0)
    if native: field('Search',-1,-1)
    logs=call('logs',b)['logs']
    if os.getenv('PROBE_LAYOUTLIB')=='1':
        deltas=[s for s in logs if s.startswith('source Editable delta ')]
        (out/'deltas.json').write_text(json.dumps(deltas,indent=2))
        assert [list(map(int,s.split()[4:7])) for s in deltas]==[[0,0,9],[1,2,1],[1,1,1],[0,8,0]],deltas
        editor=[s for s in logs if s.startswith(('source android.widget.EditText ','source field style '))]
        (out/'layoutlib.json').write_text(json.dumps(editor,indent=2))
        assert len([s for s in editor if ' replace ' in s])==4,editor
        assert not any(s.startswith('source RN field change') for s in logs)
    stale=[s for s in logs if s.startswith('source stale Search ')]
    protected=[s for s in logs if s.startswith('source protected Search ')]
    (out/'counter.json').write_text(json.dumps(dict(stale=stale,protected=protected),indent=2))
    if os.getenv('PROBE_REPLAY_OLD_TEXT')=='1':
        assert [s.split()[-1] for s in stale]==['0','2','4','6'],stale
        assert protected==['source protected Search '+row for row in ('9 9 0','8 2 0','8 2 0','0 0 0')],protected
    trace=[s for s in logs if s.startswith(('source Android editor','source Fabric event topChange','source Fabric event topSelectionChange','source TextInput.js','source AppState.js'))]
    (out/'trace.json').write_text(json.dumps(trace,indent=2))
    tag=trace[0].split()[4]
    expected=[]
    for count,pos in [(2,9),(4,2),(6,2),(8,0)]:
        if count==6:
            expected.extend([f'source Android editor topSelectionChange {tag} 6 8 0',f'source Fabric event topSelectionChange {tag}','source TextInput.js selection 6 8'])
            expected.extend(['source AppState.js '+event for event in ['blur','background','active','focus']]*5)
            expected.extend([f'source Android editor topSelectionChange {tag} 2 2 0',f'source Fabric event topSelectionChange {tag}','source TextInput.js selection 2 2'])
            if native:
                for offset in [0,8]:
                    expected.extend([f'source Android editor topSelectionChange {tag} {offset} {offset} 0',f'source Fabric event topSelectionChange {tag}',f'source TextInput.js selection {offset} {offset}'])
        # BaseInputConnection first positions the cursor at the end of the
        # replaced range. A second selection fires only if the length changes.
        cursor={4:3,6:2,8:8}.get(count) if native else None
        if cursor is not None:
            expected.append(f'source Android editor topSelectionChange {tag} {cursor} {cursor} 0')
        expected.append(f'source Android editor topChange {tag} {pos} {pos} {count}')
        if count!=6:
            expected.append(f'source Android editor topSelectionChange {tag} {pos} {pos} 0')
        if cursor is not None:
            expected.extend([f'source Fabric event topSelectionChange {tag}',f'source TextInput.js selection {cursor} {cursor}'])
        expected.extend([f'source Fabric event topChange {tag}',f'source TextInput.js change {count}'])
        if count!=6:
            expected.extend([f'source Fabric event topSelectionChange {tag}',f'source TextInput.js selection {pos} {pos}'])
    assert trace==expected,trace
    assert (out/'before.png').read_bytes()==(out/'return.png').read_bytes()
    print('PASS')
except Exception:
    diag=call("logs",b)
    (out/"failure.json").write_text(json.dumps(diag,indent=2))
    print([s for s in diag["logs"] if s.startswith(("source field style","source android.widget.EditText","source RN field","source Android editor","source TextInput.js","source editor"))][-16:])
    raise
finally:
    device.stdin.close()
    assert device.wait(timeout=20)==0
