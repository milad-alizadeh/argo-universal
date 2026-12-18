"""Local isolated guest modal driver shared by accessibility and contact tests."""
import json,os,shutil,subprocess,sys,tempfile
from pathlib import Path
from time import perf_counter_ns as now

os.chdir(Path(__file__).resolve().parent.parent)
root=Path(os.getenv('ARENA_ROOT','/Users/milad/Developer/arena-mobile'))
# A pinned archive is named for its revision; a checkout answers for itself.
revision=root.name[6:] if not (root/'.git').exists() else subprocess.check_output(['git','-C',str(root),'rev-parse','HEAD'],text=True).strip()
assert revision=='9c9ad6c309e8f1de3b715aac35f9fa909c5b23e3'
out=Path(tempfile.mkdtemp(dir='.local/matched',prefix=Path(sys.argv[0]).stem+'-'))
print(out,flush=True)
if Path(sys.argv[0]).stem=='android-drag':
    os.environ['PROBE_CAPTURE_ICON']=str(out/'icon.txt')
device=subprocess.Popen([sys.executable,'device.py'],env=dict(os.environ,
    PROBE_EXPO_ADDRESS='1',PROBE_FIRST_SCREEN='1',PROBE_KEYBOARD_FRAMES='1',PROBE_HISTORY='1'),
    stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
samples=[]

def call(op,error=None,**args):
    request=dict(app='arena',op=op,full=True,**args)
    data=json.dumps(request,separators=(',',':'))
    start=now()
    print(data,file=device.stdin,flush=True)
    line=device.stdout.readline()
    response=json.loads(line)
    elapsed=(now()-start)/1e6
    if op=='logs': return response['logs']
    ack=response.get('accepted_ns')
    row=dict(request=request,response=response,wall_ms=elapsed,bytes=len(line.encode()),
        ack_ms=(ack[0]-start)/1e6 if ack else None)
    with (out/'raw.jsonl').open('a') as stream:
        print(json.dumps(row),file=stream)
    assert response.get('error')==error,row
    if op in ('escape','moveTouch'):
        if error:
            assert not ack,row
        else:
            assert len(ack)==1 and 0<=row['ack_ms']<=elapsed,row
            samples.append(elapsed)
    return response

def capture(name):
    shutil.copy(call('screenshot')['file'],out/(name+'.png'))


def mounted_frames(settled=False,after=0):
    deadline=now()+2_000_000_000
    while True:
        frames=[s.split()[2:] for s in call('logs') if s.startswith('source mountedOpacity ')]
        if len(frames)>after:
            alpha=float(frames[-1][2])
            if (settled and alpha==1 and frames[-1][-1]=='0') or (not settled and alpha>0.3):
                return frames
        if now()>deadline:
            raise AssertionError(('opacity state missing',frames[-6:]))
