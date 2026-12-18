"""Local Add a Server permission transitions with the installed Android Expo service."""
from pathlib import Path
import json, os, shutil, subprocess, tempfile
from time import perf_counter_ns as now

os.chdir(Path(__file__).resolve().parent.parent)
out=Path(tempfile.mkdtemp(dir='.local/matched',prefix='permissions-'))
print(out,flush=True)
assert Path(os.environ['PROBE_SOURCE'],'revision').read_text().strip()=='1dd85ba48ed250626aad988ad9d94e4f1f8be156'
env=dict(os.environ,PROBE_FIRST_SCREEN='1',PROBE_PERMISSION_SERVICE='1',PROBE_ACK='1',PROBE_SURFACE='1')
switch=os.getenv('PROBE_CAMERA_SWITCH')=='1'
cmd=['python3','device.py'] if switch else ['bash','run.sh','--paired','--agent']
p=subprocess.Popen(cmd,stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True,env=env)


def call(op,error=None,**args):
    req=dict(op=op,full=True,timeout_ms=5000,**args)
    if switch:
        req.setdefault('app','argo')
        if op=='launch':
            req['op']='open'
    data=json.dumps(req)
    start=now()
    print(data,file=p.stdin,flush=True)
    line=p.stdout.readline()
    r=json.loads(line)
    end=now()
    ack=r.get('accepted_ns')
    if op!='logs':
        sample=dict(request=req,suppressed=r.get('suppressed'),frame=r.get('frame'),tree=r.get('tree'),error=r.get('error'),
                    wall_ms=(end-start)/1e6,ack_ms=(ack[0]-start)/1e6 if ack else None,bytes=len(line.encode()))
        with (out/'raw.jsonl').open('a') as f:
            print(json.dumps(sample),file=f)
    if r.get('error')!=error:
        logs=call('logs')
        print([s[:130] for s in logs['errors'] if not s.startswith('at ')],logs['logs'][-6:])
        raise RuntimeError((req,r))
    return r


def step(op,name,status,again,control,**args):
    if op=='decision':
        args['at']=call('inspect')['frame']
    r=call(op,until={'all':[{'id':'permission','value':status},{'id':control}]},**args)
    assert r['tree']['permission']==['permission',status,again],r
    assert ('camera' in r['tree'])==(status=='granted')
    if name:
        shutil.copy(call('screenshot')['file'],out/(name+'.png'))


ask='button.continue'
def request():
    step('tap',None,'prompt','true',ask,target=ask)
    call('tap',target=ask,error='camera decision pending')
    return call('inspect')['frame']


try:
    step('launch','initial','undetermined','true',ask)
    call('decision',value='grant',error='decision unavailable')
    previous=request()
    step('decision','retry','denied','true',ask,value='deny')
    assert request()>previous
    call('decision',at=previous,value='grant',error='stale frame')
    step('decision','granted','granted','true','camera',value='grant')
    before=call('inspect')
    call('fixture',target='blank',error='no barcode detected')
    assert call('inspect')['tree']==before['tree']
    cases=[('qr','fixture-invalid'),('rotated','fixture-rotated')]
    for target,value in cases:
        first=call('fixture',target=target,until={'id':'message','contains':value})
        assert not first['suppressed']
        repeat=call('fixture',target=target,until={'id':'message','contains':value})
        assert repeat['suppressed'] and repeat['frame']==first['frame'] and repeat['tree']==first['tree']
        shutil.copy(call('screenshot')['file'],out/(target+'.png'))
    if switch:
        old=call('inspect')['tree']
        arena=call('open',app='arena')
        assert 'button.menubutton' in arena['tree'] and 'camera' not in arena['tree']
        call('fixture',app='arena',target='qr',error='unsupported device operation')
        call('fixture',target='qr',error='app is backgrounded')
        call('decision',value='revoke',error='app is backgrounded')
        shutil.copy(call('screenshot',app='arena')['file'],out/'arena.png')
        assert call('open')['tree']==old
        shutil.copy(call('screenshot')['file'],out/'resumed.png')
        assert (out/'resumed.png').read_bytes()==(out/'rotated.png').read_bytes()
    for target,value in cases*10:
        call('fixture',target=target,until={'id':'message','contains':value})
    call('fixture',target='failed',until={'id':'message','contains':'fixture-unavailable'})
    failed=call('inspect')['tree']
    assert 'camera' not in failed and failed['cameraError']==['cameraError','mount']
    call('fixture',target='qr',error='requires active camera fixture')
    shutil.copy(call('screenshot')['file'],out/'mount-failure.png')
    step('decision','revoked','denied','true',ask,value='revoke')
    call('fixture',target='qr',error='requires active camera fixture')
    request()
    step('decision','blocked','denied','false','button.open-settings',value='block')
    call('decision',value='grant',error='decision unavailable')
    events=[s for s in call('logs')['logs'] if s.startswith(('source permission','source scanner','source AccessibilityInfo','source barcode','timing fixture','source RCTAppState ','source AppState.js ')) or
            'scan-camera.native' in s or 'add-server-screen.tsx' in s]
    (out/'events.json').write_text(json.dumps(events,indent=2))
    assert [s for s in events if s.startswith('source permission result')]==[
        'source permission result '+s+' never' for s in ['undetermined false true','denied false true',
            'granted true true','denied false true','denied false false']],events
    for source in ['PermissionsHook.ts','ExpoCameraManager.ts','CameraView.tsx','ExpoCamera.ts','props.ts','index.ts','scan-camera.native.tsx','add-server-screen.tsx']:
        assert any(s.endswith(source) for s in events),source
    assert (out/'initial.png').read_bytes()==(out/'retry.png').read_bytes()==(out/'revoked.png').read_bytes()
    assert len({(out/(f+'.png')).read_bytes() for f in ['initial','granted','blocked']})==3
    if switch:
        for source in ('source RCTAppState ','source AppState.js '):
            states=[s[len(source):] for s in events if s.startswith(source)]
            assert states==['inactive','background','active'],states
    codes=[json.loads(s.removeprefix('source barcode ')) for s in events if s.startswith('source barcode ')]
    values=['fixture-invalid','fixture-rotated']
    assert [c['data'] for c in codes]==[values[0],values[0],values[1],values[1]]+values*10
    assert [s for s in events if s.startswith('source scanner suppressed')]==['source scanner suppressed 1','source scanner suppressed 2']
    assert sum(s.startswith('source scanner callback') for s in events)==22
    announcements=[json.loads(s.split(' announcement ')[1]) for s in events if s.startswith('source AccessibilityInfo.js announcement ')]
    assert announcements==['Read a code, but it is not an Argo code: '+v for v in values*11]+['The camera could not start: fixture-unavailable'],announcements
    assert all(c['type']=='qr' and len(c['cornerPoints'])==4 and c['bounds']['size']['width']>0 for c in codes)
    codes=codes[:1]+codes[2:3]+codes[4:]
    for upright,rotated in zip(codes[::2],codes[1::2]):
        a,b=upright['cornerPoints'],rotated['cornerPoints']
        assert a[0]['x']<a[1]['x'] and b[0]['y']>b[1]['y']
    samples=[r for r in map(json.loads,(out/'raw.jsonl').read_text().splitlines())
             if r['request']['op']=='fixture' and not r['error'] and not r['suppressed'] and r['request']['target']!='failed'][2:]
    assert len(samples)==20
    from statistics import median
    for key in ['ack_ms','wall_ms','bytes']:
        values=sorted(r[key] for r in samples)
        print(key,median(values),values[18])
    print('PASS')
finally:
    p.stdin.close()
    assert p.wait(timeout=12)==0
