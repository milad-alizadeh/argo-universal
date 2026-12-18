"""Android motion targeting on the real Arena guest navigation route."""
import json,os,time,shutil
from modal_driver import call,capture as screenshot,device,out

def capture(name):
    screenshot(name)
    state=call('accessibility',target='androidLabels')
    nodes=state['elements']
    window=call('screenshot',source='androidWindow',at=state['frame'])
    assert window['source']=='androidWindow' and state['frame']==window['frame']
    shutil.copy(window['file'],out/(name+'-window.png'))
    (out/(name+'-nodes.json')).write_text(json.dumps(nodes,indent=2))
    if name=='home':
        field,=[n for n in nodes if n['class']=='android.widget.EditText']
        assert field['visible'] and not field['enabled'] and not field['focused']
        assert field['hint']=='Search' and field['showingHint']
        nodes=[n for n in nodes if n is not field]
    assert len(nodes)==len({n['tag'] for n in nodes})==(13 if name in ('profile','returned') else 5)
    for node in nodes:
        assert node['visible'] and node['enabled'] and node['class']=='android.widget.TextView'
        l,t,r,b=node['screenBoundsPx']
        assert 0<=l<r<=786 and 0<=t<b<=1520 and node['lines']==1 and 0<node['baselinePx']<=b-t
    if name=='language':
        assert [n['text'] for n in nodes]==['Language & Region','English','United States','English','United Kingdom']

click=os.getenv('PROBE_NAV_CLICK')=='1'
reduced=os.getenv('PROBE_NAV_REDUCED')=='1'
menu='button.menubutton'
row='button.profilerow-languageregionscreen'
def cancel(control):
    before=call('inspect')
    after=call('cancelTouch',target=control,at=before['frame'])
    assert before['tree']==after['tree']

def back(target):
    return call('hardwareBack',at=call('inspect')['frame'],until={'id':target,'enabled':True})

def verify(logs):
    def records(prefix):
        return [s[len(prefix):] for s in logs if s.startswith(prefix)]
    assert len(records('source react-native-svg/lib/commonjs/xml.js'))==1
    assert 'cover 256x257 128x128' in records('source ImageResizeMode ')
    vectors=records('source RNSVG ')
    assert vectors.count('CircleView')==3 and vectors.count('RectView')>=3 and vectors.count('PathView')>0
    assert records('source MainActivity.getLaunchOptions ')==['arena_mobile_app 1']
    assert records('source Platform.android ')==['android 36 16']
    assert records('source Android root props ')==['arena_mobile_app flagOverrides']
    assert records('source navigation state ')==['RootScreen','HomeScreen']+[
        'ProfileScreen','LanguageRegionScreen','ProfileScreen','HomeScreen']*3
    raw=[dict(pair.split('=') for pair in s.split()) for s in records('source TouchTargetHelper ')]
    js=[s.split() for s in records('source JSTouchDispatcher ')]
    assert len([v for v in records('source BorderDrawable ') if v.endswith(' 1.0 10.0')])>=6
    assert records('source Activity.onWindowFocusChanged ')==['true']
    assert records('source Android ViewTreeFocus ')==['true']
    assert records('source Activity.dispatchTouchEvent ')==['0','1']+[e['action'] for e in raw[1:]]
    assert len(raw)==(11 if click else 17) and len(js)==len(raw)+1
    clicks=records('source Android ACTION_CLICK ')
    assert len(clicks)==(3 if click else 0)
    assert records('source ViewGroupClickEvent ')==['topClick '+tag for tag in clicks]
    assert records('source Android topClick ')==[tag+' 1' for tag in clicks]
    miss=raw.pop(0)
    assert miss['target']!=miss['expected'] and js[0][1]==miss['target']
    assert js[1][1]==miss['target']
    payloads=[json.loads(s) for s in records('source TouchEventEmitter ')]
    assert len(payloads)==(5 if click else 8)
    for i,(name,event) in enumerate(item for batch in payloads for item in batch):
        edge=raw[i]
        assert js[i+2]==['top'+name[0].upper()+name[1:],edge['target']]
        assert edge['target']==edge['expected']==str(event['target'])
        assert abs(event['timestamp']-int(edge['ns'])/1e6)<0.00001
        assert [event['pageX'],event['pageY']]==list(map(float,edge['page'].split(',')))
        assert [event['locationX'],event['locationY']]==list(map(float,edge['local'].split(',')))
    assert records('source Android responder presses ')==['touchCancel 0','touchEnd 1','touchCancel 0']+['touchEnd 1']*(2 if click else 5)
    assert [s.split()[-1] for s in records('source native callback ')]==['WillAppear','Appear']+['WillDisappear','WillAppear','Disappear','Appear']*12
    cancelled='tracked=true cancelled=true handled=false requests=0'
    released='tracked=true cancelled=false handled=true requests=1'
    assert records('source Activity.Back ')==[cancelled,released,released]*3
    stamps=[float(s) for s in records('source BackHandler.android ')]
    assert len(stamps)==6 and stamps==[float(s) for s in records('source DeviceEventManagerModule hardwareBackPress ')]
    assert len([s for s in records('source stack ') if s.endswith(' Settled')])==13
    assert bool(records('source stackFrame '))!=reduced
    assert len(records('source instant stack '))==(12 if reduced else 0)
    assert (out/'profile-nodes.json').read_bytes()==(out/'returned-nodes.json').read_bytes()
    assert (out/'profile-window.png').read_bytes()==(out/'returned-window.png').read_bytes()
    assert len({(out/(name+'-window.png')).read_bytes() for name in ('home','profile','language')})==3
    assert (out/'profile.png').read_bytes()==(out/'returned.png').read_bytes()

try:
    home=call('open')['tree']
    if reduced:
        frame=call('inspect')['frame']
        assert call('reduceMotion',at=frame,enabled=True)['changed']
    capture('home')
    call('tap','invalid Android position',target=menu,pointPx=[786,1])
    call('tap','Android navigation target unavailable',target=menu,pointPx=[392,188])
    assert call('inspect')['tree']==home
    cancel(menu)
    for i in range(3):
        profile=call('tap',target=menu,until={'id':row,'enabled':True})['tree']
        if not i:
            capture('profile')
            cancel(row)
        if click and not i:
            controls=call('accessibility',target='androidControls')
            (out/'controls.json').write_text(json.dumps(controls,indent=2))
            call('activate','missing or ambiguous accessible name',target='androidControls',
                 label='Unknown',at=controls['frame'])
            call('activate','stale frame',target='androidControls',
                 label='Language & Region',at=controls['frame']-1)
            assert call('inspect')['tree']==profile
        start=time.perf_counter_ns()
        surface='androidControls' if click else 'androidLabels'
        native=call('accessibility',target=surface)
        field='label' if click else 'text'
        label,=[n for n in native['elements'] if n[field]=='Language & Region' and n['visible']]
        l,t,r,b=label['screenBoundsPx']
        until={'id':'screen','value':'LanguageRegionScreen'}
        if click:
            assert label['press'] and label['enabled']
            language=call('activate',target=surface,label=label[field],at=native['frame'],until=until)
        else:
            language=call('tap',target=row,at=native['frame'],pointPx=[(l+r)//2,(t+b)//2],until=until)
        after=call('accessibility',target='androidLabels',at=language['frame'])
        elapsed=(time.perf_counter_ns()-start)/1e6
        assert [n['text'] for n in after['elements'] if n['visible']]==['Language & Region','English','United States','English','United Kingdom']
        with (out/('observe-click-observe.jsonl' if click else 'observe-tap-observe.jsonl')).open('a') as stream:
            print(json.dumps(dict(iteration=i+1,tag=label['tag'],bounds=label['screenBoundsPx'],
                before=native['frame'],after=after['frame'],wall_ms=elapsed)),file=stream)
        if not i: capture('language')
        cancelled=call('hardwareBack',at=language['frame'],cancel=True)
        assert cancelled['cancelled'] and not cancelled['handled'] and not cancelled['defaultInvoked']
        assert cancelled['tree']==language['tree'] and cancelled['frame']==language['frame']
        assert back(row)['tree']==profile
        if not i: capture('returned')
        assert back(menu)['tree']==home
    verify(call('logs'))
    print('PASS route')
except Exception:
    print(call('logs')[-4:])
    raise
finally:
    logs=call('logs')
    (out/'trace.json').write_text(json.dumps(logs,indent=2))
    print([s[:120] for s in logs if s.startswith('source TouchTargetHelper')][-4:])
    device.stdin.close()
    assert device.wait(timeout=20)==0
