"""Run only inside the designated disposable Session. Review each screenshot before input."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import time
import uuid

SESSION = '8074251c-17e7-43c1-91df-b780c1e2ab48'
CHECKOUT = 'nimble-lantern-e2ab48'
ORIGINAL = 'EE6DB327-8F4D-4175-876A-C0DE278B793A'
OUT = Path('.local/matched/stock-ui')
STOCK_ONLY = 'F59B864F-5E03-4D9E-ABDD-875440E24722'
clock = time.monotonic_ns


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def run(args):
    result = subprocess.run(args, capture_output=True, timeout=45)
    require(result.returncode == 0, 'Command failed: ' + ' '.join(args[:3]))
    return result.stdout


def operation(name, **params):
    params['sessionId'] = SESSION
    return json.loads(run(['argo','run',name,'--params',json.dumps(params),'--wait']))


def check_status(status, udid):
    require(str(uuid.UUID(udid)).upper()==udid and udid!=ORIGINAL, 'Not the isolated UDID')
    # App build state and OS input connection are independent in simulator-state.ts.
    # Only this disposable device may run the stock OS case after a failed app build.
    phase=status['phase']
    stock=(udid==STOCK_ONLY and phase['kind']=='failed' and phase.get('step')=='build'
           and phase.get('runName') is None)
    require(status['selected']==udid and status['control']=='agent' and status['streaming']
            and (phase['kind']=='live' or stock),'Lease not live under Agent control')
    device=next(d for d in status['devices'] if d['udid']==udid)
    use=device['use']
    require(device['booted'] and use['kind']=='leased' and use['current']
            and use['checkout']==CHECKOUT and use['project']=='argo-universal','Wrong lease')


def guard(udid):
    check_status(operation('simulator.status'),udid)
    runs=operation('run.status')['configurations']
    require(all(c['status']=='stopped' for c in runs),'Checkout has active Runs')
    require(operation('simulator.lease')['udid']==udid,'Changed lease')
    check_status(operation('simulator.status'),udid)


def snapshot(udid, path):
    guard(udid)
    start=clock()
    run(['xcrun','simctl','io',udid,'screenshot',str(path)])
    end=clock()
    require(path.read_bytes()[:8]==b'\x89PNG\r\n\x1a\n','No PNG')
    return (end-start)/1e6


def pixels(path):
    data=run(['/opt/homebrew/bin/ffmpeg','-nostdin','-v','error','-i',str(path),
              '-vf','scale=160:320,format=gray','-frames:v','1','-f','rawvideo','-'])
    require(len(data)==160*320,'Bad sample')
    return data[160*20:]


def confirm(approved,current):
    # Ignore the status bar. Reject changed layout, overlays and larger animations.
    one,two=pixels(approved),pixels(current)
    changed=sum(abs(x-y)>16 for x,y in zip(one,two))
    require(changed < len(one)*0.003,'Display changed since review. Reinspect current capture.')


def action(args):
    if args.action in ('settings','search'):
        require(args.xy and all(0.01<x<0.99 for x in args.xy),'Fractional target required')
        return 'simulator.tap',dict(x=args.xy[0],y=args.xy[1])
    require(not args.xy,'Coordinates only for reviewed tap targets')
    if args.action=='type':
        return 'simulator.type',dict(text='rookie')
    require(args.action=='home','Unsupported action')
    return 'simulator.home',{}


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('udid')
    parser.add_argument('action',choices=['capture','home','settings','search','type'])
    parser.add_argument('--reviewed',help='Basename of reviewed PNG in this Session’s evidence folder')
    parser.add_argument('--xy',nargs=2,type=float)
    parser.add_argument('--clean-test-only',action='store_true',required=True)
    args=parser.parse_args()
    os.umask(0o077)
    require(Path.cwd().name==CHECKOUT and os.getenv('ARGO_TOKEN'),'Run from the clean Checkout root')
    check_status(operation('simulator.status'),args.udid)
    require(Path(operation('session.get')['checkout']['path']).resolve()==Path.cwd(),'Wrong Checkout')
    require(OUT.resolve()==Path.cwd()/OUT,'Evidence must remain in the clean Checkout')
    OUT.mkdir(parents=True,exist_ok=True)
    stem=str(time.time_ns())+'-'+args.action
    before=OUT/(stem+'-before.png')
    record=dict(action=args.action,xy=args.xy,before=before.name)
    try:
        record['before_capture_ms']=snapshot(args.udid,before)
        if args.action=='capture':
            return
        require(args.reviewed and Path(args.reviewed).name==args.reviewed and args.reviewed.endswith('.png'),
                'Review a test capture before input')
        approved=OUT/args.reviewed
        require(approved.is_file() and not approved.is_symlink(),'Missing review capture')
        confirm(approved,before)
        name,params=action(args)
        check_status(operation('simulator.status'),args.udid)
        start=clock()
        reply=operation(name,**params)
        record['ack_ms']=(clock()-start)/1e6
        record['accepted']=reply.get('accepted') is True and reply.get('control')=='agent'
        require(record['accepted'],'Input declined. Stop.')
        after=OUT/(stem+'-after.png')
        record['after_capture_ms']=snapshot(args.udid,after)
        record['to_capture_ms']=(clock()-start)/1e6
        record['after']=after.name
    finally:
        with (OUT/'trials.jsonl').open('a') as output:
            print(json.dumps(record),file=output)
        print(json.dumps(record))


if __name__=='__main__':
    main()
