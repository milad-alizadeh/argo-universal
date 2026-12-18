"""Warm IPC and cold process costs. Only already paired local test state is accepted."""
import json, os, statistics, subprocess, tempfile, sys
from pathlib import Path
from progress import verify_progress
import menu, resident
from time import perf_counter_ns as now
memory=os.environ.get("PROBE_RSS")=="1"
paired_only=os.environ.get('ARGO_ONLY')=='1'
use_menu=memory or os.environ.get("ARENA_LOCALE_TEST")=="1"

os.chdir(Path(__file__).resolve().parent.parent)
folder = Path(tempfile.mkdtemp(dir='.local/matched',prefix='roundtrip-'))
print(folder,flush=True)
runs = int(sys.argv[1]) if len(sys.argv)>1 else 5
samples = []
switch='switch.follow-up-suggestions'
home='button.homescreen-searchboxbutton'
search=[json.loads(s) for s in Path('arena/search.jsonl').read_text().splitlines()]
push=[json.loads(s) for s in Path('arena/push.jsonl').read_text().splitlines()]

def exchange(name, request, screen=None):
    global app
    payload=json.dumps(dict(request,full=True,timeout_ms=7000),separators=(',',':'))+'\n'
    begin=now()
    if request['op']=='launch':
        args=['bash','arena/run.sh'] if lane=='arena' else ['bash','run.sh','--paired','--agent']
        app=subprocess.Popen(args,env=dict(os.environ,PROBE_ACK='1',ARENA_LOCALE_TEST='1' if use_menu and lane=='arena' else '0',ARENA_NORMAL='1' if lane=='arena' else '0',ARENA_MEDIA='0'),
                             stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
    app.stdin.write(payload)
    app.stdin.flush()
    line=app.stdout.readline()
    r=json.loads(line)
    end=now()
    assert 'error' not in r,(name,r.get('error'))
    tree=r.get('tree',{})
    state=tree.get('screen',[None,None])[1]
    if screen: assert state==screen,(name,state)
    ack=r.get('accepted_ns',[])
    if request['op'] in ('push','tap','type','background','foreground'):
        assert len(ack)==1 and begin<=ack[0]<=end, (name,ack)
    row=dict(lane=lane,trial=trial,step=name,wall_ms=(end-begin)/1e6,
             ack_ms=(ack[0]-begin)/1e6 if ack else None,agent_us=r['us'],frame=r.get('frame'),
             sent=len(payload.encode()),received=len(line.encode()),screen=state)
    if memory and request['op'] in ('launch','foreground','tap','type'):
        row.update(resident.snapshot(app))
    samples.append(row)
    with (folder/'samples.jsonl').open('a') as output:print(json.dumps(row),file=output)
    return r

def observe(name,screen):
    for _ in range(4): exchange('inspect '+name,{'op':'inspect'},screen)

def resume(ready,target):
    hidden=exchange('background',{'op':'background'})
    assert hidden['state']=='background'
    visible=exchange('foreground',{'op':'foreground','until':{'id':target,'enabled':True}})
    assert visible['state']=='active' and visible['frame']>hidden['frame']
    assert visible['tree']==ready['tree']

def verify_state(logs):
    trace=[s for s in logs if s.startswith(('source RCTAppState ','source AppState.js ','source offline arena ',
                                           'source Argo foreground ','source encrypted resume '))]
    (folder/f'{lane}-{trial}.json').write_text(json.dumps(trace,indent=2))
    for key in ('RCTAppState','AppState.js'):
        assert [line.split()[-1] for line in trace if line.startswith('source '+key+' ')]==['inactive','background','active']
    if lane=='argo':
        assert 'source Argo foreground false open' in trace
        assert trace.count('source Argo foreground true open')==2
        assert trace.count('source encrypted resume system.info open')==1
    else:
        assert trace.count('source offline arena session check')==1
        assert trace.count('source offline arena flush')==2

def argo():
    ready=exchange('launch',{'op':'launch','until':{'id':'button.composer','enabled':True}})
    assert {'button.projects-0','button.agents-0','button.plugins-0'} <= ready['tree'].keys()
    resume(ready,'button.composer')
    observe('Settings',ready['tree']['screen'][1])
    result=exchange('Composer',{'op':'tap','target':'button.composer','until':{'id':'picker.auto-compact'}})
    initial=result['tree'][switch][2]
    assert initial in ('true','false')
    observe('Composer',result['tree']['screen'][1])
    for value in ('false' if initial=='true' else 'true',initial):
        exchange('toggle '+value,{'op':'tap','target':switch,'until':{'id':switch,'value':value}})
    logs=exchange('verify',{'op':'logs'})['logs']
    verify_state(logs)
    presses = [s for s in logs if s.startswith(('source Expo Button.onButtonPress ',
        'source Fabric event topButtonPress ','source router.navigate '))]
    (folder/f'button-{trial}.json').write_text(json.dumps(presses,indent=2))
    assert len(presses)==3 and presses[0].startswith('source Expo Button.onButtonPress ')
    assert presses[1].startswith('source Fabric event topButtonPress ')
    assert presses[2]=='source router.navigate /settings/composer'
    for suffix in ['/settings-pages.tsx','/settings-field-group.tsx','/field-link.ios.tsx']:
        assert any(s.startswith('source ') and s.endswith(suffix) for s in logs),suffix
    assert sum('ToggleView.onIsOnChange' in line for line in logs)==2
    assert any('encrypted system' in line for line in logs)

def arena():
    ready=exchange('launch',push[0],'HomeScreen')
    resume(ready,home)
    observe('Home','HomeScreen')
    if use_menu:
        menu.drive(exchange,observe)
    else:
        exchange('push API',push[1],'LanguageRegionScreen')
        observe('Language','LanguageRegionScreen')
        exchange('Back',push[3],'HomeScreen')
    exchange('open Search',search[2])
    typed=exchange('type rookie',search[3])
    assert typed['tree']['search'][2]=='rookie'
    exchange('clear',search[5])
    exchange('dismiss',search[6],'HomeScreen')
    logs=exchange('verify',{'op':'logs'})['logs']
    verify_state(logs)
    trace=[s for s in logs if s.startswith(('source stack','source RNSScreen','source native callback','source animated progress','source navigation ','source local analytics '))]
    (folder/f'transition-{trial}.json').write_text(json.dumps(trace,indent=2))
    if use_menu: return menu.verify(trace)
    tags=[s.split()[3] for s in trace if s.startswith('source stack ') and s.endswith(' WillAppear')]
    assert len(tags)==3 and tags[0]==tags[2] and tags[0]!=tags[1]
    verify_progress(trace,*tags[:2])

flows=[('argo',argo),('arena',arena)]
if paired_only: flows=flows[:1]
elif use_menu and not memory: flows=flows[1:]
for trial in range(1,runs+1):
    for lane,flow in flows:
        app=None
        try:
            flow()
            print(lane,trial,'pass',flush=True)
        finally:
            if app:
                app.stdin.close()
                app.wait(timeout=10)
for lane,name in dict.fromkeys((x['lane'],x['step']) for x in samples if x['step']!='verify'):
    group=[row for row in samples if (row['lane'],row['step'])==(lane,name)]
    print(lane,name,len(group),*[round(statistics.median(x[k] for x in group),3) if group[0][k] is not None else '-' for k in ['ack_ms','wall_ms','received']])
