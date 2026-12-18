"""Time existing stock control metadata and readiness only, without opening apps."""
from pathlib import Path
import subprocess
import sys
import json
import time
import tempfile

session, expected, count = sys.argv[1:]
base = Path('.local/matched')
base.mkdir(parents=True, exist_ok=True)
out=Path(tempfile.mkdtemp(prefix='stock-',dir=base))
print(out,flush=True)
file=out/'metadata.jsonl'
arena=Path('/Users/milad/Developer/arena-mobile')


def timed(cmd, cwd=None):
    start=time.monotonic_ns()
    p=subprocess.run(cmd,cwd=cwd,capture_output=True,timeout=35)
    return p,(time.monotonic_ns()-start)/1e6


def operation(name):
    cmd=['argo','run',name,'--params',json.dumps({'sessionId':session}),'--wait']
    p,ms=timed(cmd)
    if p.returncode:
        raise RuntimeError(name+' unavailable')
    return json.loads(p.stdout),ms


def sample(i,label,ms,**data):
    record=dict(i=i,label=label,ms=ms,**data)
    with file.open('a') as f:
        print(json.dumps(record),file=f)
    print(label,i,round(ms,3),data,flush=True)


def check(i):
    s,ms=operation('simulator.status')
    device=next(d for d in s['devices'] if d['udid']==expected)
    if not (s['selected']==expected and device['booted'] and device['use']['current']
            and s['phase']['kind']=='live' and s['streaming'] and s['control']=='agent'):
        raise RuntimeError('No confirmed current live agent lease')
    sample(i,'status',ms,run=s['appRun'],ios=device['iosVersion'],model=device['modelName'])
    return s


def lease(i):
    l,ms=operation('simulator.lease')
    if l['udid']!=expected:
        raise RuntimeError('Lease changed')
    sample(i,'existingLease',ms)
    return l['udid']


def stock(i):
    check(i)
    udid=lease(i)
    p,ms=timed(['xcrun','simctl','bootstatus',udid])
    sample(i,'bootstatus',ms,code=p.returncode,alreadyBooted=b'already booted' in p.stdout.lower())
    if p.returncode:
        raise RuntimeError('readiness unavailable')
    p,ms=timed(['lane','status','--json'],arena)
    if p.returncode:
        raise RuntimeError('lane status unavailable')
    lanes=[r for r in json.loads(p.stdout) if r.get('androidSerial') or r.get('androidDeviceName')]
    current=[r for r in lanes if r.get('worktree')==str(arena)]
    sample(i,'laneStatus',ms,android=len(lanes),exact=len(current),
           uncertain=sum(r['state']=='uncertain' for r in lanes))


def installed(i,bundle):
    check(i)
    udid=lease(i)
    start=time.monotonic_ns()
    p=subprocess.run(['xcrun','simctl','get_app_container',udid,bundle,'app'],
                     stdout=subprocess.DEVNULL,stderr=subprocess.PIPE,timeout=35)
    ms=(time.monotonic_ns()-start)/1e6
    sample(i,'appBundleLookup',ms,bundle=bundle,code=p.returncode,found=p.returncode==0,
           notFound=any(t in p.stderr.lower() for t in (b'no such file',b'not installed',b'not found')))


if count=='argo':
    for i in range(7):
        installed(i,'app.argo.dev')
elif count=='bundles':
    for i,bundle in enumerate(('app.argo.dev','com.arenaclub.mobile.dev')):
        installed(i,bundle)
else:
    for iteration in range(int(count)):
        stock(iteration)
