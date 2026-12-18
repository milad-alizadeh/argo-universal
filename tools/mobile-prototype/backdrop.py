"""Measure the change inside Argo's capsule against paired backdrop reversals."""
from compare import scene, out
from pathlib import Path
import hashlib, json, os, shutil, statistics, subprocess, sys, tempfile
from time import perf_counter_ns as now

os.chdir(out.parent)
names=['regular','reversed','dark','night']
dest=Path(tempfile.mkdtemp(dir=out/'matched',prefix='backdrop-'))
print(dest,flush=True)
def capture():
    proc=subprocess.Popen(['bash','run.sh','--glass','--agent'],text=True,stdin=subprocess.PIPE,stdout=subprocess.PIPE)
    def request(op,**options):
        start=now()
        print(json.dumps(dict(op=op,full=True,timeout_ms=7000,**options)),file=proc.stdin,flush=True)
        reply=json.loads(proc.stdout.readline())
        with (dest/'capture.jsonl').open('a') as log:
            print(json.dumps(dict(op=op,wall_ms=(now()-start)/1e6,result=reply)),file=log)
        if 'error' in reply: raise RuntimeError(reply['error'])
        return reply
    try:
        state=request('launch',until=dict(id='glass',value='regular'))
        for i,name in enumerate(names):
            if i:
                state=request('tap',target='reverse',at=state['frame'],until={'all':[
                    dict(id='stripe.0',value='#30ba91' if i%2 else '#115dcc'),
                    dict(id='theme',value='dark' if i>=2 else 'light'),
                    dict(id='box',value='72' if i>=2 else '40')]})
            previous=None
            for attempt in range(12):
                reply=request('screenshot',source='compositor')
                assert reply['source']=='compositor' and reply['frame']==state['frame']
                pixels=subprocess.check_output(['ffmpeg','-v','error','-i',reply['file'],'-f','rawvideo','-pix_fmt','rgb24','-'])
                if len(pixels)!=786*1584*3:
                    previous=None
                    continue
                if pixels==previous:
                    shutil.copyfile(reply['file'],dest/f'mac-{name}.png')
                    break
                previous=pixels
            else:raise RuntimeError('window did not stabilize')
        logs=request('logs')
        assert not logs['errors']
    finally:
        proc.stdin.close()
        assert proc.wait(timeout=10)==0

def score(first,second,cx):
    images=[scene(dest/f'{system}-{name}.png',scale) for system,scale in [('mac',2),('ios',3)] for name in (first,second)]
    samples={'core':[],'rim':[],'outside':[]}
    for y in range(160):
        for x in range(320):
            distance=max(abs(x+.5-cx)-80,0)**2+(y+.5-80)**2
            zone='core' if distance<=32**2 else 'rim' if distance<=40**2 else 'outside'
            for m0,m1,i0,i1 in zip(*(image(x,y) for image in images)):
                mac,ios=m1-m0,i1-i0
                samples[zone].append((abs(mac),abs(ios),abs(mac-ios)))
    result={}
    for zone,rows in samples.items():
        result[zone]=dict(zip(['mac_change','ios_change','delta_mae'],[round(statistics.mean(c),3) for c in zip(*rows)]))
    return result

live=sys.argv[1:]==['--capture']
if not live and sys.argv[1:]!=['--saved']:raise SystemExit('choose --capture or --saved')
if live:capture()
hashes={}
for system in ['mac','ios']:
    for name in names:
        f=f'{system}-{name}.png'
        if not live or system=='ios':shutil.copyfile(out/f,dest/f)
        dims=subprocess.check_output(['ffprobe','-v','error','-show_entries','stream=width,height','-of','csv=p=0',dest/f],text=True).strip()
        expected={'mac':'786,1584','ios':'1206,2622'}[system]
        if dims!=expected: raise ValueError(f'{f} dimensions {dims}, expected {expected}')
        hashes[f]=hashlib.sha256((dest/f).read_bytes()).hexdigest()
results=dict(light=score('regular','reversed',160),dark=score('dark','night',192))
(dest/'result.json').write_text(json.dumps(dict(source='new Mac, saved iOS' if live else 'both saved',sha256=hashes,results=results),indent=2))
print(results)
for item in results.values():
    assert item['outside']['delta_mae']<5,'unmatched backdrop or registration'
    assert min(item['core']['mac_change'],item['core']['ios_change'])>1,'missing backdrop response'
