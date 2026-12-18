"""Argo BandCapsule accessibility source, native callback and opaque fill."""
import json, os, shutil, subprocess, tempfile, statistics
from pathlib import Path
from time import perf_counter_ns as now

os.chdir(Path(__file__).resolve().parent.parent)
out=Path(tempfile.mkdtemp(dir='.local/matched',prefix='transparency-'))
print(out,flush=True)
p=subprocess.Popen(['bash','run.sh','--glass','--agent'],env=dict(os.environ,PROBE_ACK='1',PROBE_SURFACE='1'),
    stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
samples=[]
def call(op,**args):
    request=dict(op=op,full=True,timeout_ms=6000,**args)
    line=json.dumps(request,separators=(',',':'))
    t=now()
    print(line,file=p.stdin,flush=True)
    data=p.stdout.readline()
    result=json.loads(data)
    elapsed=(now()-t)/1e6
    if op!='logs':
        with (out/'raw.jsonl').open('a') as stream:
            print(json.dumps(dict(request=request,result=result,wall_ms=elapsed,received=len(data.encode()))),file=stream)
    if 'error' in result:
        raise RuntimeError((result,call('logs')['errors'][-6:]))
    return result,elapsed

def switch(enabled,changed=True):
    frame=call('inspect')[0]['frame']
    result,elapsed=call('reduceTransparency',enabled=enabled,at=frame)
    assert result['changed']==changed and (result['frame']!=frame)==changed
    glass=result['tree']['glass']
    assert glass[1]==('none' if enabled else 'regular') and ('bg-card' in glass[2])==enabled
    if changed:samples.append(elapsed)

def capture(name):
    shutil.copy(call('screenshot')[0]['file'],out/(name+'.png'))

def move(phase):
    result,_=call('tap',target='reverse',at=call('inspect')[0]['frame'],until={'all':[
        {'id':'theme','value':'dark' if phase>=2 else 'light'},
        {'id':'box','value':'72' if phase>=2 else '40'},
        {'id':'stripe.0','value':'#30ba91' if phase%2 else '#115dcc'}]})
    assert result['tree']['glass'][1]=='none'

try:
    call('launch',until=dict(id='glass',value='regular'))
    for phase in range(4):
        switch(True)
        switch(True,False)
        capture('opaque-'+str(phase))
        switch(False)
        capture('regular-'+str(phase))
        switch(True)
        move((phase+1)%4)
        switch(False)
    logs=call('logs')[0]
    assert not logs['errors'],logs['errors']
    trace=[s for s in logs['logs'] if 'reduceTransparencyChanged' in s or 'liquid-glass/' in s or 'GlassView.swift' in s or 'band-capsule' in s]
    (out/'trace.json').write_text(json.dumps(trace,indent=2))
    for source,values in [('RCTAccessibilityManager',['1','0']),('AccessibilityInfo.js',['true','false'])]:
        assert [s.split()[-1] for s in trace if s.startswith('source '+source+' reduceTransparencyChanged')]==values*8
    assert trace.count('source Expo GlassView.swift mounted and checked')==1
finally:
    p.stdin.close()
    assert p.wait(timeout=10)==0

def pixels(index):
    path=out/f'opaque-{index}.png'
    data=subprocess.check_output(['ffmpeg','-v','error','-i',path,'-f','rawvideo','-pix_fmt','rgb24','-'])
    assert len(data)==786*1520*3
    def rgb(x,y):
        pos=(int(x*2)+786*int(y*2))*3
        return tuple(data[pos:pos+3])
    interior=[rgb(x,y) for x in range(150,270) for y in range(323,365)]
    return set(interior),rgb(160,278)
for i in (0,2):
    left,background=pixels(i)
    right,reversed_color=pixels(i+1)
    print(i,len(left),list(left)[:3],background,reversed_color)
    assert left==right and len(left)==1 and background!=reversed_color
    assert all(abs(c-(23 if i else 255))<=3 for c in next(iter(left)))
print('PASS',statistics.median(samples),samples)
