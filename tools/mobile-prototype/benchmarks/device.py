"""Exercise two independent native hosts over a single persistent agent pipe."""
import json, os, shutil, statistics, subprocess, sys, tempfile
from pathlib import Path
from time import perf_counter_ns as now
import menu, uuid

os.chdir(Path(__file__).resolve().parent.parent)
out = Path(tempfile.mkdtemp(dir='.local/matched', prefix='device-'))
print(out, flush=True)
rows = []
traits = '--appearance' in sys.argv
if traits:
    os.environ['PROBE_APPEARANCE']='appearance-'+uuid.uuid4().hex
device = subprocess.Popen([sys.executable, 'device.py'], stdin=subprocess.PIPE,
                          stdout=subprocess.PIPE, text=True)


def call(app, op, expected=None, **args):
    wire = json.dumps(dict(app=app, op=op, full=True, **args), separators=(',', ':'))
    start = now()
    print(wire, file=device.stdin, flush=True)
    line = device.stdout.readline()
    r = json.loads(line)
    end = now()
    assert r.get('error') == expected, (app, op, r.get('error'))
    screen = r.get('tree', {}).get('screen', [None,None])[1]
    stamps = r.get('accepted_ns', [])
    row = dict(ack_ms=(stamps[0]-start)/1e6 if stamps else None,
               hide_us=r.get('hide_us'), adapter_us=r.get('us'), app=app, op=op, target=args.get('target'), active=r['active'],
               screen=screen, frame=r.get('frame'), wall_ms=(end-start)/1e6,
               sent=len(wire.encode())+1, received=len(line.encode()), error=expected)
    if traits:
        row.update(value=args.get('value'), at=args.get('at'), changed=r.get('changed'),
                   scheme=r.get('tree',{}).get('colorScheme',[None,None])[1], state=r.get('state'))
    rows.append(row)
    with (out/'raw.jsonl').open('a') as f:
        print(json.dumps(row), file=f)
    return r


def shot(app, name):
    file = out/(name+'.png')
    shutil.copy(call(app, 'screenshot')['file'], file)
    return file.read_bytes()


def tap(app, target, next_id):
    return call(app, 'tap', target=target, until={'id':next_id,'enabled':True})['tree']


a, b = 'argo', 'arena'
cycles = 5
try:
    assert call(None,'list')['apps'] == {a:'stopped',b:'stopped'}
    root = call(a, 'open')['tree']
    detail = tap(a, 'button.composer', 'switch.follow-up-suggestions')
    assert detail['screen'][1] == 'Composer'
    composer = shot(a, 'composer')
    home = call(b, 'open')['tree']
    assert tap(b, menu.MENU, menu.ROW)['screen'][1] == menu.PROFILE
    locale = tap(b, menu.ROW, menu.BACK)
    assert locale['screen'][1] == menu.LOCALE
    language = shot(b, 'language')
    assert call(None,'list')['apps'] == {a:'background',b:'active'}
    call(a, 'back', expected='app is backgrounded')
    for i in range(cycles):
        if traits:
            value=['dark','dark','light','dark','light'][i]
            hidden=call(a,'inspect')
            assert hidden['state']=='background' and hidden['active']==b and hidden['tree']==detail
            argo_frame=hidden['frame']
            if i==0:
                call(a,'systemAppearance',expected='stale frame',at=argo_frame-1,value=value)
            update=call(a,'systemAppearance',at=argo_frame,value=value)
            assert update['active']==b and update['state']=='background'
            assert update['changed']==(i!=1)
            detail=detail | {'colorScheme':['colorScheme',value]}
            assert update['tree']==detail,(update['tree'],detail)
            arena=call(b,'inspect')
            assert arena['tree']==locale and arena['state']=='active'
            live=call(b,'systemAppearance',at=arena['frame'],value=value)
            assert live['state']=='active' and live['changed']==(i!=1)
            locale=locale | {'colorScheme':['colorScheme',value]}
            assert live['tree']==locale and 'appearance' not in locale
            assert shot(b,'language-hidden-'+str(i))==language
        for name, tree, other in [(a,detail,b),(b,locale,a)]:
            warning = call(name,'memoryWarning')
            assert warning['state']=='background' and warning['active']==other
            assert warning['warnings']==i+1
            r = call(name, 'open')
            assert r['active']==name and r['tree']==tree
            if traits and name==a:
                pixels=shot(a,'resume-'+str(i))
                if i==0:
                    dark=pixels
                    assert dark!=composer
                assert pixels==(dark if value=='dark' else composer)
    assert shot(b,'language-return') == language
    assert tap(b,menu.BACK,menu.ROW)['screen'][1] == menu.PROFILE
    assert tap(b,menu.BACK,menu.MENU)==home
    call(None,'home')
    assert call(None,'list')['apps']=={a:'background',b:'background'}
    assert call(a,'open')['tree']==detail
    assert shot(a,'composer-return')==composer
    assert call(a,'back',until={'id':'button.composer','enabled':True})['tree']==root
    for name in [a,b]:
        response = call(name,'logs')
        known = ('fixture boolean @guest_mode_enabled true', 'registered arena_mobile_app',
                 'unmounted src/screens/MaintenanceScreen', 'unsupported TurboModule RNSModule',
                 'unsupported manager RNCMaskedView')
        unexpected = [s for s in response['errors'] if name != b or
                      (s not in known and not s.startswith('omitted assets/'))]
        assert unexpected == (['stale frame'] if traits and name==a else []), unexpected
        (out/(name+'-diagnostics.json')).write_text(json.dumps(response['errors'],indent=2))
        logs = response['logs']
        if name == b:
            adapters = sorted(set(s[8:] for s in logs if s.startswith('adapter ')))
            (out/'arena-adapters.json').write_text(json.dumps(adapters, indent=2))
        trace = [s for s in logs if s.startswith(('timing visibility ', 'source RCTAppState ', 'source AppState.js ',
                 'source src/contextProvider/themeProvider/', 'source src/contextProvider/combinedProvider/',
                 'source Appearance.js ', 'source RCTAppearance ', 'source encrypted resume ', 'source stack ', 'source offline arena '))]
        (out/(name+'.json')).write_text(json.dumps(trace,indent=2))
        for source in ['RCTAppState','AppState.js']:
            actual=[s.split(' ',2)[2] for s in trace if s.startswith('source '+source+' ')]
            expected=[]
            for i in range(cycles):
                expected.extend(['inactive','background',f'memoryWarning {i+1}','active'])
            expected.extend(['inactive','background'])
            if name==a: expected.append('active')
            assert actual==expected,(actual,expected)
        if name==a:
            if traits:
                ordered=[s for s in trace if s.startswith(('source AppState.js ','source RCTAppearance ','source Appearance.js '))]
                for i,value in enumerate(['dark',None,'light','dark','light']):
                    pos=ordered.index('source AppState.js memoryWarning '+str(i+1))
                    changes=[] if not value else ['source RCTAppearance appearanceChanged '+value,'source Appearance.js change '+value]
                    assert ordered[pos-len(changes)-1:pos]==['source AppState.js background']+changes,ordered
                assert sum('Appearance.js change' in s for s in ordered)==4
            assert trace.count('source encrypted resume system.info open')==cycles+1
        else:
            assert 'source src/contextProvider/themeProvider/ThemeContext.tsx' in logs
            assert 'adapter src/contextProvider/themeProvider/ThemeContext' not in logs
            if traits:
                changes=[s for s in trace if s.startswith(('source RCTAppearance ','source Appearance.js '))]
                assert changes==[prefix+value for value in ['dark','light','dark','light']
                                 for prefix in ['source RCTAppearance appearanceChanged ','source Appearance.js change ']],changes
            menu.verify(logs)
        samples=[r['wall_ms'] for r in rows if r['op']=='open' and r['app']==name]
        print(name, 'first',samples[0],'switch',samples[1:cycles+1], 'median',statistics.median(samples[1:cycles+1]))
    call(b,'close')
    assert call(a,'inspect')['tree']==root
    call(a,'close')
    assert call(None,'list')['apps']=={a:'stopped',b:'stopped'}
    print('PASS')
finally:
    device.stdin.close()
    assert device.wait(timeout=30)==0
