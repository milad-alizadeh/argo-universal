"""Check real paired Settings navigation. Requires a retained isolated test phone."""
from pathlib import Path
from time import perf_counter_ns as now
from itertools import groupby
import json, os, subprocess, tempfile, shutil, statistics

os.chdir(Path(__file__).resolve().parent.parent)
pin='1dd85ba48ed250626aad988ad9d94e4f1f8be156'
assert Path(os.environ['PROBE_SOURCE'],'revision').read_text().strip()==pin
out=Path(tempfile.mkdtemp(dir='.local/matched',prefix='settings-stack-'))
print(out,flush=True)
timings=[]
def run(film, rounds, reduced=False, links=False):
    env=dict(os.environ,PROBE_ACK='1',PROBE_SURFACE='1')
    if film: env['PROBE_MOTION']='1'
    else: env.pop('PROBE_MOTION',None)
    mode='capture' if film else 'repeat'
    if reduced:mode='fade-'+mode
    if links:mode='url-'+mode
    prefix='fade-' if reduced else 'url-' if links else ''
    rejected=[]
    start=now()
    p=subprocess.Popen(['bash','run.sh','--paired','--agent'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True,env=env)
    def call(op,expected=None,**args):
        t=start if op=='launch' else now()
        print(json.dumps(dict(op=op,full=True,timeout_ms=6000,**args)),file=p.stdin,flush=True)
        line=p.stdout.readline()
        r=json.loads(line)
        end=now()
        if expected:
            assert r.get('error')==expected,r
            rejected.append(expected)
            return r
        if 'error' in r:
            if op!='logs':print(call('logs')['errors'][:4])
            raise RuntimeError((op,r['error']))
        if op!='logs':
            ack=r.get('accepted_ns')
            item=dict(mode=mode,op=op,enabled=r.get('enabled'),changed=r.get('changed'),wall_ms=(end-t)/1e6,ack_ms=(ack[0]-t)/1e6 if ack else None,
                      frame=r['frame'],bytes=len(line.encode()),tree=r.get('tree'))
            with (out/'samples.jsonl').open('a') as file:print(json.dumps(item),file=file)
            if not film:timings.append(item)
        return r
    def shot(name):
        shutil.copy(call('screenshot')['file'],out/(prefix+name+'.png'))
    composer='button.composer'
    switch='switch.follow-up-suggestions'
    try:
        home=call('launch',until=dict(id=composer,enabled=True))['tree']
        assert home['screen'][1]=='Settings' and 'back' not in home
        def change(value,expected):
            frame=call('inspect')['frame']
            result=call('reduceMotion',at=frame,enabled=value)
            assert result['changed']==expected and result['enabled']==value
        if reduced:
            change(True,True)
            change(True,False)
        if film:shot('settings')
        for _ in range(rounds):
            current=call('inspect')
            assert composer in current['tree']
            if links:
                url='argo:///settings/composer'
                at=current['frame']
                if film:
                    call('incomingURL',at=at,url=url+'?unexpected=1',expected='unsupported local URL')
                    call('incomingURL',at=at-1,url=url,expected='stale frame')
                    assert call('inspect')['frame']==at
                receipt=call('incomingURL',at=at,url=url)
                page=receipt['tree']
                if film:
                    call('incomingURL',at=receipt['frame'],url=url,expected='requires paired Settings')
            else:
                page=call('tap',target=composer,until=dict(all=[dict(id=switch,enabled=True),dict(id='back')]))['tree']
            assert page['screen'][1]=='Composer' and composer not in page
            if film:shot('composer')
            returned=call('back',until=dict(id=composer,enabled=True))['tree']
            assert returned==home and switch not in returned
            if film:shot('returned')
        if reduced:change(False,True)
        log=call('logs')
        assert log['errors']==rejected,log['errors'][:4]
        if links:(out/(mode+'-rejections.json')).write_text(json.dumps(rejected))
        trace=[s for s in log['logs'] if s.startswith(('source RCTLinkingManager','source Linking.js','source redirectSystemPath','source RCTAccessibilityManager','source AccessibilityInfo.js','source fadeFrame','source transition clock','source stack','source native','source page','source navigation','source Expo Button','source Fabric event','source router','source StackRouter','source RNSScreen','source captured','source encrypted system.info')) or '/+native-intent.ts' in s or '/settings/_layout.tsx' in s or '/navigation/section-' in s]
        (out/(mode+'.json')).write_text(json.dumps(trace,indent=2))
        verify(trace,rounds,links)
        fades=[line.split()[2:] for line in trace if line.startswith('source fadeFrame ')]
        if reduced:
            for source,values in [('RCTAccessibilityManager',['1','0']),('AccessibilityInfo.js',['true','false'])]:
                assert [s.split()[-1] for s in trace if s.startswith('source '+source+' reduceMotionChanged')]==values
            assert len(fades)==sum(s.startswith('source stackFrame ') for s in trace)
            assert all(float(x)==float(y)==0 for d,x,y,opacity in fades)
            for d,group in groupby(fades,key=lambda row:row[0]):
                opacity=[float(row[-1]) for row in group]
                assert opacity==sorted(opacity,reverse=True) and opacity[-1]==0 and any(0<x<1 for x in opacity)
        else:assert not fades
        if film:
            assert sum(s.startswith('source captured ') for s in trace)==2
            for name in ['push','back']:shutil.copy('.local/'+name+'.png',out/(prefix+name+'.png'))
            assert (out/(prefix+'returned.png')).read_bytes()==(out/(prefix+'settings.png')).read_bytes()
    finally:
        p.stdin.close()
        assert p.wait(timeout=10)==0

def verify(trace,rounds,links):
    delivery=[line for line in trace if line.startswith(('source RCTLinkingManager url','source Linking.js','source redirectSystemPath'))]
    assert delivery==['source RCTLinkingManager url argo:///settings/composer','source Linking.js url argo:///settings/composer','source redirectSystemPath /settings/composer']*(rounds if links else 0),delivery
    for fragment in ['Expo Button.onButtonPress','topButtonPress']:
        assert sum(fragment in s for s in trace)==(0 if links else rounds),fragment
    assert any('encrypted system.info' in s for s in trace)
    for fragment in ['StackRouter NAVIGATE','StackRouter GO_BACK','navigation push animated 1','navigation pop animated 1']:
        assert sum(fragment in s for s in trace)==rounds,fragment
    assert trace.count('source RNSScreenStack finish')==1+2*rounds
    native=[tuple(s.split()[3:]) for s in trace if s.startswith('source stack ')]
    root=native[0][0]
    children=[tag for tag,kind in native if kind=='Dismiss']
    assert len(set(children))==len(children)==rounds and root not in children
    expected=[(root,'WillAppear'),(root,'Appear'),(root,'Settled')]
    for child in children:
        expected.extend([(root,'WillDisappear'),(child,'WillAppear'),(root,'Disappear'),(child,'Appear'),
            (child,'Settled'),(child,'WillDisappear'),(root,'WillAppear'),(child,'Dismiss'),
            (child,'Disappear'),(root,'Appear'),(root,'Settled')])
    assert expected==native,native
    callbacks=[tuple(s.split()[3:]) for s in trace if s.startswith('source native callback ')]
    assert callbacks==[event for event in expected if event[1] not in ('Settled','Dismiss')],callbacks
    frames=[s.split()[2:] for s in trace if s.startswith('source stackFrame ')]
    groups=[(d,list(samples)) for d,samples in groupby(frames,key=lambda row:row[0])]
    assert [d for d,_ in groups]==['1','-1']*rounds
    for d,samples in groups:
        progress=[float(row[-1]) for row in samples]
        assert progress==sorted(progress) and progress[-1]==1 and any(0<x<1 for x in progress),progress
    print('root',root,'children',children,'frame counts',[len(rows) for _,rows in groups])

run(True,1)
run(False,3)
run(True,1,True)
run(False,3,True)
run(True,1,links=True)
run(False,3,links=True)
for name in ['settings','composer','returned']:
    assert (out/(name+'.png')).read_bytes()==(out/('url-'+name+'.png')).read_bytes()
    assert (out/(name+'.png')).read_bytes()==(out/('fade-'+name+'.png')).read_bytes()
for mode in ['repeat','fade-repeat','url-repeat']:
    for action in ('launch','inspect','incomingURL' if mode=='url-repeat' else 'tap','back'):
        samples=[r['wall_ms'] for r in timings if r['op']==action and r['mode']==mode]
        print(mode,action,samples,statistics.median(samples))
