"""Drive Argo's Android field components, drawn by Compose, via the device protocol."""
import json,os,shutil,subprocess,sys,tempfile,time
from pathlib import Path
from picture import Picture

out=Path(tempfile.mkdtemp(dir='.local/matched',prefix='android-argo-compose-'))
print(out,flush=True)
device=subprocess.Popen([sys.executable,'device.py'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
a='argo'
times={}

def call(op,name=None,error=None,app=a,**kw):
    begin=time.perf_counter_ns()
    print(json.dumps(dict(op=op,app=app,full=True,**kw)),file=device.stdin,flush=True)
    line=device.stdout.readline()
    result=json.loads(line)
    end=time.perf_counter_ns()
    elapsed=(end-begin)/1e6
    if name: times[name]=round(elapsed,2)
    if op!='logs':
        ack=result.get('accepted_ns')
        with (out/'raw.jsonl').open('a') as stream:
            print(json.dumps(dict(app=app,op=op,args=kw,name=name,start_ns=begin,end_ns=end,
                ms=elapsed,ack_ms=(ack[0]-begin)/1e6 if ack else None,
                bytes=len(line.encode()),reply=result)),file=stream)
    assert result.get('error')==error,(op,kw,result)
    return result

def capture(name):
    path=out/(name+'.png')
    shutil.copy(call('screenshot',source='composeWindow')['file'],path)
    return Picture(path)

def language_round(i,home):
    def arena(op,name=None,**args):
        return call(op,name,app='arena',**args)
    def capture_window(name,frame):
        shot=arena('screenshot',source='androidWindow',at=frame)
        shutil.copy(shot['file'],out/(name+'.png'))

    row='button.profilerow-languageregionscreen'
    profile=arena('tap',f'profile_{i}',target='button.menubutton',
                  until={'id':row,'enabled':True})
    if not i: capture_window('profile',profile['frame'])
    before=arena('accessibility',f'observe_{i}',target='androidLabels')
    label,=[item for item in before['elements'] if item['visible'] and item['text']=='Language & Region']
    x,y,right,bottom=label['screenBoundsPx']
    screen=arena('tap',f'language_{i}',at=before['frame'],target=row,
                 pointPx=[(x+right)//2,(y+bottom)//2],until={'id':'screen','value':'LanguageRegionScreen'})
    after=arena('accessibility',f'observed_{i}',target='androidLabels',at=screen['frame'])
    assert [v['text'] for v in after['elements'] if v['visible']]==[
        'Language & Region','English','United States','English','United Kingdom']
    if not i: capture_window('language',screen['frame'])
    returned=arena('hardwareBack',f'profile_back_{i}',at=screen['frame'],until={'id':row,'enabled':True})
    assert returned['tree']==profile['tree']
    if not i:
        capture_window('profile-return',returned['frame'])
        assert Picture(out/'profile.png')==Picture(out/'profile-return.png')
    result=arena('hardwareBack',f'home_back_{i}',at=returned['frame'],
                 until={'id':'button.menubutton','enabled':True})
    assert result['tree']==home['tree']
    return result


try:
    settings=call('open','launch_ms')['tree']
    assert settings['button.composer'][:2]==['button','Composer'],settings
    home=capture('settings')
    # The Screen commits twice: its content claims the column. Compare with the frame that holds.
    settings=call('inspect')['tree']
    toggle='switch.follow-up-suggestions'
    # The pushed screen is ready once both its rows are in the window.
    pushed={'all':[{'id':toggle,'enabled':True},{'id':'button.auto-compact'}]}
    composer=call('tap','push_ms',target='button.composer',until=pushed)['tree']
    assert composer['screen'][1]=='Composer'
    row='button.auto-compact'
    assert composer[row][:2]==['button','Auto-compact'],composer
    first=composer[toggle][2]
    assert first in ('true','false')
    start=capture('composer')
    assert start!=home
    flipped='false' if first=='true' else 'true'
    # A real touch on the row: Compose's toggleable answers, React stores it, Compose redraws.
    changed=call('tap','toggle_ms',target=toggle,until={'id':toggle,'value':flipped})['tree']
    assert changed[toggle][2]==flipped
    toggled=capture('toggled')
    assert toggled!=start
    assert not call('windowFocus',focused=False)['focused']
    call('tap',target=toggle,error='window has no focus')
    assert call('windowFocus',focused=True)['focused']
    assert call('inspect')['tree']==changed
    for i in range(5):
        arena=call('open',f'arena_{i}',app='arena')
        assert arena['tree']['button.menubutton']
        if not i: shutil.copy(call('screenshot',app='arena',source='androidWindow')['file'],out/'arena.png')
        if os.getenv('PROBE_MATCHED_NAV')=='1':
            arena=language_round(i,arena)
        hidden=call('inspect')
        assert hidden['state']=='background' and not hidden['focused'] and hidden['tree']==changed
        call('tap',target=toggle,error='app is backgrounded')
        result=call('hardwareBack',f'return_{i}',app='arena',at=arena['frame'],until={'id':'button.menubutton'})
        assert result['defaultInvoked'] and result['moveTaskToBack'] and result['active']==a
        window=result['nextWindow']
        assert window['focused'] and window['state']=='active' and window['tree']==changed
        assert capture(f'resumed-{i}')==toggled
    if os.getenv('PROBE_MATCHED_NAV')=='1':
        arena_logs=call('logs',app='arena')['logs']
        states=[s.split()[-1] for s in arena_logs if s.startswith('source navigation state ')]
        assert states==['RootScreen','HomeScreen']+['ProfileScreen','LanguageRegionScreen','ProfileScreen','HomeScreen']*5,states
        callbacks=[s.split()[-1] for s in arena_logs if s.startswith('source native callback ')]
        assert callbacks==['WillAppear','Appear']+['WillDisappear','WillAppear','Disappear','Appear']*20,callbacks
        (out/'arena-events.json').write_text(json.dumps(dict(states=states,callbacks=callbacks)))
    lifecycle=[s for s in call('logs')['logs'] if s.startswith('source Compose lifecycle ')]
    assert [s.split()[-1] for s in lifecycle][-20:]==['ON_PAUSE','ON_STOP','ON_START','ON_RESUME']*5,lifecycle
    (out/'lifecycle.json').write_text(json.dumps(lifecycle,indent=2))
    # Each response is the observation for the next action. No captures in this loop.
    observed=window
    for i in range(20):
        value=first if i%2==0 else flipped
        assert observed['tree'][toggle][2]!=value
        observed=call('tap',f'warm_{i}',at=observed['frame'],target=toggle,until={'id':toggle,'value':value})
        assert observed['tree']==(composer if i%2==0 else changed)
    assert capture('after-loop')==toggled
    restored=call('tap',target=toggle,until={'id':toggle,'value':first})['tree']
    assert restored==composer
    assert capture('restored')==start
    # The picker row opens Material's AlertDialog in its own Android window, above the Activity's.
    held=composer[row][2]
    opened=call('tap','dialog_ms',target=row,until={'id':'button.cancel','enabled':True})['tree']
    choices={key:node for key,node in opened.items() if key.startswith('radio.')}
    assert len(choices)==7 and row not in opened and toggle not in opened,opened
    assert [node[1] for node in choices.values() if node[2]=='true']==[held],choices
    assert capture('dialog') not in (start,home)
    other=next(key for key,node in choices.items() if node[2]=='false')
    picked=call('tap','choose_ms',target=other,until={'id':row,'contains':choices[other][1]})['tree']
    assert picked[row][2]==choices[other][1] and not any(key.startswith('radio.') for key in picked),picked
    again=call('tap',target=row,until={'id':other,'value':'true'})['tree']
    assert [key for key in again if key.startswith('radio.') and again[key][2]=='true']==[other],again
    assert call('tap','cancel_ms',target='button.cancel',until={'id':row,'enabled':True})['tree']==picked
    # Android's other two ways out of a dialog: the Back key, and a touch on the dimmed space around it.
    closed={'id':row,'enabled':True}
    shown=call('tap',target=row,until={'id':'button.cancel','enabled':True})['frame']
    assert call('hardwareBack','dialog_back_ms',at=shown,until=closed)['tree']==picked
    call('tap',target=row,until={'id':'button.cancel','enabled':True})
    assert call('tap','dialog_outside_ms',target='window.outside',until=closed)['tree']==picked
    call('tap',target=row,until={'id':'button.cancel','enabled':True})
    original=next(key for key,node in choices.items() if node[1]==held)
    assert call('tap',target=original,until={'id':row,'contains':held})['tree']==composer
    assert capture('picker-restored')==start
    frame=call('inspect')['frame']
    back=call('hardwareBack','back_ms',at=frame,until={'id':'button.composer'})['tree']
    assert back==settings,{k:(back.get(k),settings.get(k)) for k in {*back,*settings} if back.get(k)!=settings.get(k)}
    assert capture('returned')==home
    # The toolbar's own Back button, found by its accessibility label and tapped in the Android window.
    again=call('tap',target='button.composer',until=pushed)['tree']
    assert again['back']==['back','Navigate up'] and again['screen']==['screen','Composer'],again
    assert call('back','header_back_ms',until={'id':'button.composer'})['tree']==settings
    assert capture('header-back')==home
    logs=call('logs')['logs']
    (out/'logs.json').write_text(json.dumps(logs,indent=2))
    # Every React Native view is mounted by its own view manager, under React Native Screens' stack.
    assert 'source Activity.content HostRootView in com.android.internal.policy.DecorView' in logs
    tree=next(s for s in logs if s.startswith('source ReactTree com.'))
    for manager in ['react.views.view.ReactViewManager','react.views.text.ReactTextViewManager','react.uimanager.LayoutShadowNode',
                    'swmansion.rnscreens.ScreenStackViewManager','swmansion.rnscreens.ScreenViewManager',
                    'swmansion.rnscreens.ScreenStackHeaderConfigViewManager','swmansion.rnscreens.ScreenStackHeaderSubviewManager']:
        assert manager in tree,manager
    # The app's own theme and React Navigation's header, drawn by React Native Screens' toolbar.
    assert 'source Theme AppTheme' in logs
    assert any(s.startswith('source ScreensActivity androidx.fragment.app.') for s in logs)
    for file in ['react-native-screens/lib/commonjs/components/ScreenStackHeaderConfig.js',
                 'expo-router/build/react-navigation/native-stack/views/useHeaderConfigProps.js']:
        assert 'source '+file in logs,file
    shown=[s.split(' ',4)[4] for s in logs if s.startswith('source Stack header shown ')]
    assert shown[0]=='Settings' and 'Composer' in shown and shown[-1]=='Settings',shown
    events={s.split()[3] for s in logs if s.startswith('source React event ')}
    assert {'topAttached','topHeaderHeightChange','topTransitionProgress','topFinishTransitioning','topDismissed','topHeaderBackButtonClicked'}<=events,events
    assert 'source SoLoader yoga' in logs
    touches=[s.rsplit(' ',1)[1] for s in logs if s.startswith('source Activity.dispatchTouchEvent ')]
    # Push, first change, 20 warm changes, restore, three picker openings, a second push and the
    # toolbar's Back. Rejected inputs and touches in the dialog's window must not reach the Activity.
    assert touches==['0','1']*30,touches
    assert 'source Activity.Back tracked=true cancelled=false handled=true requests=1' in logs
    states=[s.split()[-1] for s in logs if s.startswith('source Activity.lifecycle ')]
    assert states==['create','resume']+['pause','resume']*5,states
    for file in ['fields/field-group/field-group.android.tsx','fields/field-toggle/field-toggle.android.tsx',
                 'fields/field-row/field-row-list-item.android.tsx','native/host/host.android.tsx']:
        assert any(s.endswith('packages/kit/src/primitives/'+file) for s in logs),file
    assert any('/@expo/ui/src/jetpack-compose/Host/index.tsx' in s for s in logs)
    subprocess.run([sys.executable,'android-state/compose-summary.py',str(out)],check=True)
    print(times)
    if os.getenv('PROBE_MATCHED_NAV')=='1':
        assert any(s.startswith('source encrypted system.info') for s in logs)
        dropped=[s for s in logs if s.startswith('source dropped event ')]
        assert all(s.startswith('source dropped event HeaderHeightChange ') for s in dropped),dropped
        (out/'mode.json').write_text(json.dumps(dict(native_only=os.environ['PROBE_NATIVE_WINDOW_ONLY']=='1')))
    print('PASS argo compose')
finally:
    device.stdin.close()
    assert device.wait(timeout=20)==0
