"""Exercise the isolated app UI. Never modify a pre-existing custom setting."""
import json, os, shutil, subprocess, tempfile, time
from pathlib import Path
from contextlib import contextmanager

os.chdir(Path(__file__).resolve().parent.parent)
base=Path('.local/matched')
base.mkdir(exist_ok=True)
out=Path(tempfile.mkdtemp(dir=base,prefix='picker-'))
print(out,flush=True)
key='picker.auto-compact'
toggle='switch.follow-up-suggestions'

def private_run():
    return subprocess.check_output(['node','--input-type=module','-e',
        "import {isolatedRun} from './local-device.mjs';console.log(JSON.stringify(isolatedRun()))"])

fixture=private_run()
@contextmanager
def launch():
    assert fixture==private_run()
    app=subprocess.Popen(['bash','run.sh','--paired','--agent'],env=dict(os.environ,PROBE_ACK='1'),
                         stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
    def request(op, **params):
        start=time.perf_counter_ns()
        app.stdin.write(json.dumps(dict(op=op,timeout_ms=9000,full=True,**params))+'\n')
        app.stdin.flush()
        result=json.loads(app.stdout.readline())
        end=time.perf_counter_ns()
        row=dict(op=op,wall_ms=(end-start)/1e6,frame=result.get('frame'),error=result.get('error'))
        if result.get('accepted_ns'): row['ack_ms']=(result['accepted_ns'][0]-start)/1e6
        if key in result.get('tree',{}):
            row['selection']=result['tree'][key][2]
            row['toggle']=result['tree'][toggle][2]
        if op=='logs':
            row['events']=[s for s in result['logs'] if s.startswith(('source picker menu','source Expo PickerView','source Fabric event topSelectionChange','source encrypted system.info'))]
        with (out/'events.jsonl').open('a') as log:print(json.dumps(row),file=log)
        print(row,flush=True)
        assert 'error' not in result,row
        return result
    try:
        request('launch',until={'id':'button.composer','enabled':True})
        ready=request('tap',target='button.composer',until={'id':key,'enabled':True})
        yield request, ready['tree']
    finally:
        try:
            diagnostics=request('logs')
            assert any('encrypted system.info' in s for s in diagnostics['logs'])
        finally:
            app.stdin.close()
            app.wait(timeout=12)

def capture(request,name):
    path=Path(request('screenshot')['file'])
    assert path==Path('.local/agent.png').resolve()
    shutil.copyfile(path,out/(name+'.png'))

def choose(request,tag,label):
    assert private_run()==fixture
    r=request('choose',target=key,value=tag)
    assert r['tree'][key][2]==label and r['tree'][toggle][2]==initial

attempted=False
try:
    with launch() as (request,tree):
        assert tree[key][2]=='Agent default'
        assert [o['tag'] for o in tree[key][4]]==['default','50000','100000','150000','200000','300000','500000']
        initial=tree[toggle][2]
        capture(request,'before')
        attempted=True
        choose(request,'50000','50k tokens')
        capture(request,'selected')
    with launch() as (request,tree):
        assert tree[key][2]=='50k tokens' and tree[toggle][2]==initial
        capture(request,'persisted')
finally:
    if attempted:
        with launch() as (request,tree):
            if tree[key][2]=='50k tokens':
                choose(request,'default','Agent default')
            else:
                assert tree[key][2]=='Agent default'
        assert [o['tag'] for o in tree[key][4]]==['default','50000','100000','150000','200000','300000','500000']
        with launch() as (request,tree):
            assert tree[key][2]=='Agent default' and tree[toggle][2]==initial
            capture(request,'restored')

records=list(map(json.loads,(out/'events.jsonl').read_text().splitlines()))
events=[s for r in records for s in r.get('events',[])]
assert sum(s.startswith('source picker menu') for s in events)==2
assert sum('topSelectionChange' in s for s in events)==2
assert [s.split()[-1] for s in events if 'PickerView selection' in s]==['1','0']
assert (out/'before.png').read_bytes()==(out/'restored.png').read_bytes()
assert (out/'selected.png').read_bytes()==(out/'persisted.png').read_bytes()
assert (out/'selected.png').read_bytes()!=(out/'before.png').read_bytes()
