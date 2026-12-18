"""Inset dispatch and Back in the retained offline Arena guest."""
import json, os
from modal_driver import call,capture,device,out,mounted_frames

shown={'id':'keyboardInset','value':'304'}
hidden={'id':'keyboardInset','value':'0'}
menu='button.homescreen-searchboxbutton'
try:
    call('open')
    call('tap',target=menu,until={'all':[shown,{'id':'focus','value':'search'}]})
    native=os.getenv('PROBE_LAYOUTLIB')=='1'
    for i in range(5):
        state=call('keyboard')
        assert state['reportedVisible'] and state['focus']=='search'
        assert state['metrics']==dict(height=280,screenX=0,screenY=456,width=393)
        value='rookie'+str(i)
        call('type',target='search',text=value,until={'id':'search','value':value})
        tree=call('inspect')['tree']
        assert tree['keyboardInset'][1:]==['304','60','396']
        if i==0: capture('shown')
        frame=call('inspect')['frame']
        call('hardwareBack','stale frame',at=frame-1,until=hidden)
        result=call('hardwareBack',at=frame,until=hidden)
        assert result['consumer']=='ime' and result['keyboard']['metrics'] is None
        assert result['tree']['search'][2]==value and result['tree']['focus'][1]=='search'
        assert result['tree']['keyboardInset'][1:]==['0','60','700']
        if i==0: capture('hidden')
        current=call('keyboard')
        call('screenshot','stale frame',at=frame)
        second=call('hardwareBack',at=current['frame'],until={'id':menu})
        assert second['consumer']=='dialog' and second['handled']
        assert not second['conditionMet'] and not second['listener']
        assert second['tree']==result['tree']==call('inspect')['tree']
        call('dismissKeyboard',until=hidden)
        if native:
            node,=call('accessibility',target='search')['elements']
            assert node['visible'] and not node['focused'] and node['text']==value,node
        call('restoreKeyboard',until=shown)
        if native:
            node,=call('accessibility',target='search')['elements']
            assert node['visible'] and node['focused'] and node['text']==value,node
    clear='button.searchbox-crossbutton'
    if native:
        before=call('inspect')
        capture('before-clear')
        call('cancelTouch','stale frame',target=clear,at=0)
        cancelled=call('cancelTouch',target=clear,at=before['frame'])
        assert cancelled['tree']==before['tree']
        mounted_frames(settled=True)
        capture('cancelled')
        assert (out/'before-clear.png').read_bytes()==(out/'cancelled.png').read_bytes()
    cleared=call('tap',target=clear,until={'id':'search','value':''})
    if native:
        assert clear not in cleared['tree']
        call('tap','unknown or disabled target',target=clear)
        capture('cleared')
    call('tap',target='button.search-history-modal-background-dismiss',until={'id':menu,'enabled':True})
    assert not call('keyboard')['reportedVisible']
    logs=call('logs')
    trace=[s for s in logs if s.startswith(('source Android MotionEvent','source Android responder presses','source Pressability','source Android touch sound','source TouchEventEmitter','source Fabric responder','source Android ImageButton','source android.widget.EditText','source Android editor','source Fabric event topChange','source TextInput.js','source ReactModalHostView','source Fabric event topRequestClose','source Modal.js','source ReactRootView','source Android Keyboard.js','source keyboard command','source DeviceEventManagerModule','source BackHandler.android'))]
    (out/'trace.json').write_text(json.dumps(trace,indent=2))
    assert not any('hardwareBackPress' in s or 'BackHandler.android' in s for s in trace)
    assert [s.split()[-1] for s in trace if s.startswith('source TextInput.js change')]==['2','4','6','8','10']
    assert len([s for s in trace if s.startswith('source Fabric event topChange ')])==5
    if native:
        clicks=[s.split('down=')[-1] for s in trace if s.startswith('source Android ImageButton')]
        assert clicks==['1 end=1 clicks=0','1 end=1 clicks=1'],clicks
        assert any('removeIcon' in s for s in trace)
        signals=[s.split()[2] for s in trace if s.startswith('source Pressability RESPONDER_')]
        assert signals==['RESPONDER_GRANT','RESPONDER_TERMINATED','RESPONDER_GRANT','RESPONDER_RELEASE'],signals
        presses=[s.split()[-2:] for s in trace if s.startswith('source Android responder presses ')]
        assert presses==[['touchCancel','0'],['touchEnd','1']],presses
        responders=[s.split()[-2:] for s in trace if s.startswith('source Fabric responder ')]
        batches=[json.loads(s.split(' ',2)[2]) for s in trace if s.startswith('source TouchEventEmitter ')]
        times=[list(map(int,s.split()[-2:])) for s in trace if s.startswith('source Android MotionEvent ns ')]
        assert len(batches)==len(times)==2
        edges=[float(s.split()[-1]) for s in trace if s.startswith('source Pressability RESPONDER_')]
        for index,(batch,pair) in enumerate(zip(batches,times)):
            assert 0 < pair[0] <= pair[1],pair
            for edge,((_,event),ns) in enumerate(zip(batch,pair)):
                for ms in (event['timestamp'],event['changedTouches'][0]['timestamp'],edges[2*index+edge]):
                    assert abs(ms-ns/1e6)<0.00001,(ms,ns)
        tag=str(batches[0][0][1]['target'])
        assert responders==[[tag,'true'],[tag,'false']]*2,responders
        for batch,end in zip(batches,['touchCancel','touchEnd']):
            assert [name for name,event in batch]==['touchStart',end]
            assert all(str(event['target'])==tag for _,event in batch)
        assert trace.count('source Android touch sound suppressed')==1
    assert 'source Modal.js Android' in trace
    tag=result['tree']['modal'][1]
    assert trace.count(f'source ReactModalHostView back topRequestClose 1 {tag}')==5
    assert trace.count(f'source Fabric event topRequestClose {tag}')==5
    native=[json.loads(s.split(' ',2)[2])[0] for s in trace if s.startswith('source ReactRootView')]
    js=[s.split(' ')[3] for s in trace if s.startswith('source Android Keyboard.js')]
    assert [name for name,_ in native]==js==['keyboardDidShow','keyboardDidHide']*6
    print('PASS')
except Exception:
    print(call('logs')[-8:])
    print(str(call('inspect'))[:480])
    raise
finally:
    device.stdin.close()
    assert device.wait(timeout=20)==0
