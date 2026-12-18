"""Exercise the same BandCapsule backdrop on the Mac. Capture this window only."""
import shutil, json, os, pathlib, statistics, subprocess, time

os.chdir(pathlib.Path(__file__).parent)
out=pathlib.Path('.local')
p=subprocess.Popen(['bash','run.sh','--glass','--agent'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
def call(**req):
    t=time.perf_counter_ns()
    print(json.dumps(req),file=p.stdin,flush=True)
    response=json.loads(p.stdout.readline())
    if 'error' in response: raise RuntimeError(response)
    return (time.perf_counter_ns()-t)/1e6,response

def capture(name):
    path=call(op='screenshot')[1]['file']
    shutil.copyfile(path,out/f'mac-{name}.png')

try:
    start,state=call(op='launch',until={'id':'glass','value':'regular'},timeout_ms=10000)
    print(start,state)
    capture('regular')
    samples=[]
    for i in range(24):
        phase=(i+1)%4
        conditions=[{'id':'stripe.0','value':'#30ba91' if phase%2 else '#115dcc'},
                    {'id':'theme','value':'dark' if phase>=2 else 'light'},
                    {'id':'box','value':'72' if phase>=2 else '40'}]
        ms,state=call(op='tap',target='reverse',at=state['frame'],until={'all':conditions})
        samples.append([ms,state['paint_us']/1000])
        if i<3:capture(['reversed','dark','night'][i])
    logs=call(op='logs')[1]
    assert not logs['errors'],logs['errors']
    assert 'source Expo GlassView.swift mounted and checked' in logs['logs']
    print('first',samples[:4])
    for v in zip(*samples[4:]):
        print('median',statistics.median(v),'p95',sorted(v)[18])
    (out/'glass-metrics.json').write_text(json.dumps(dict(launch=start,samples=samples,logs=logs),indent=2))
finally:
    p.stdin.close()
    p.wait(timeout=8)
