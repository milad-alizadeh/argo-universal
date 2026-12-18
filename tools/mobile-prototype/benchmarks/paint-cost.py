"""Compare clear fills on/off in a single host build. Run via pin.sh."""
from pathlib import Path
import hashlib, json, math, os, statistics, subprocess, sys, tempfile

os.chdir(Path(__file__).resolve().parent.parent)
out=Path(tempfile.mkdtemp(dir='.local/matched',prefix='paint-cost-'))
print(out,flush=True)
baseline=None
samples=[]
modes=['clear','skip']


def comparable(event):
    # A contact keeps the same phase, coordinates and target across processes.
    # Its native monotonic clock origin differs. Keep the raw trace intact.
    if event.startswith('source Pressability '):
        return event.rsplit(' ',1)[0]
    if event.startswith('source TouchEventEmitter '):
        pair=json.loads(event.split(' ',2)[2])
        for _,payload in pair:
            del payload['timestamp']
            for collection in ('changedTouches','targetTouches','touches'):
                for point in payload[collection]:
                    del point['timestamp']
        return pair
    return event


def run(mode):
    env=dict(os.environ)
    env.pop('PROBE_PHASES',None)
    env.pop('PROBE_PAINT_EMPTY',None)
    if mode=='clear':
        env['PROBE_PAINT_EMPTY']='1'
    result=subprocess.run([sys.executable,'benchmarks/two-editors.py'],env=env,
                          stdout=subprocess.PIPE,text=True)
    print(mode,result.stdout,flush=True)
    result.check_returncode()
    directory=Path(result.stdout.splitlines()[0])
    rows=list(map(json.loads,(directory/'raw.jsonl').read_text().splitlines()))
    signals=[(row['request'],{k:v for k,v in row['result'].items()
              if k not in ('paint_us','us','accepted_ns','hide_us','frame')}) for row in rows]
    images={p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in directory.glob('*.png')}
    assert len(images)==4
    events={name:list(map(comparable,json.loads((directory/(name+'.json')).read_text()))) for name in ['arena','argo']}
    with (out/'runs.jsonl').open('a') as f:
        print(json.dumps(dict(mode=mode,path=str(directory),images=images)),file=f)
    for op in ('open','dismissKeyboard','restoreKeyboard','screenshot'):
        matches=[row for row in rows if row['request']['app']=='arena'
                 and row['request']['op']==op and not row['result'].get('error')]
        if op=='open':matches=matches[1:]
        assert len(matches)==(2 if op=='screenshot' else 5)
        for row in matches:
            samples.append(dict(mode=mode,op=op,path=str(directory),wall_ms=row['wall_ms'],
                                bytes=row['bytes'],frame=row['result']['frame']))
    return dict(images=images,events=events,signals=signals)


for pair in range(4):
    for mode in (modes if pair%2==0 else reversed(modes)):
        observed=run(mode)
        if baseline is None:
            baseline=observed
        for key in observed:
            assert observed[key]==baseline[key],key
        (out/'samples.json').write_text(json.dumps(samples,indent=2))
for op in ('open','dismissKeyboard','restoreKeyboard','screenshot'):
    for mode in modes:
        series=sorted(r['wall_ms'] for r in samples if r['mode']==mode and r['op']==op)
        print(op,mode,len(series),statistics.median(series),series[math.ceil(len(series)*.95)-1])
print('PASS')
