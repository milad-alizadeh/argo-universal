"""Single contact across focus loss and paired app switching."""
import json, shutil, time

def exercise(call,out,settings,shown):
    clear='button.searchbox-crossbutton'
    def arena(op,**kw): return call(op,'arena',**kw)
    def shot(name): shutil.copy(arena('screenshot')['file'],out/(name+'.png'))
    def logs():
        return [s for s in arena('logs')['logs'] if s.startswith(('source Android window','source iconEdge','source mountedClock',
            'source mountedOpacity','source Pressability ','source TouchEventEmitter edge',
            'source Android responder presses','source AppState.js','source Fabric responder'))]
    def down():
        before=arena('inspect')
        event=arena('touchDown',target=clear,at=before['frame'])
        assert event['held']==clear and event['tree']==before['tree']
        return before['frame']
    def wait_settled():
        deadline=time.monotonic()+2
        while time.monotonic()<deadline:
            frames=[s for s in logs() if s.startswith('source mountedOpacity ')]
            if frames and frames[-1].split()[4]=='1.00000000': return
        raise AssertionError('opacity did not settle')
    try:
        for i in range(5):
            frame=down()
            if not i:
                shot('held')
                arena('touchDown',target=clear,at=frame,error='pointer already down')
                arena('touchUp',target=clear,at=0,error='stale frame')
            assert call('open','argo')['tree']==settings
            arena('touchUp',target=clear,at=frame,error='app is backgrounded')
            arena('open',until=shown)
            ready=arena('inspect')
            assert ready['tree']['search'][2]=='Rékie 🏀' and 'held' not in ready
            arena('touchUp',target=clear,at=ready['frame'],error='no matching pointer')
            assert arena('selection',target='search')['selection']==[6,2]
            if i==0:
                wait_settled()
                shot('settled')
                assert (out/'held.png').read_bytes()!=(out/'before.png').read_bytes()
                assert (out/'settled.png').read_bytes()==(out/'before.png').read_bytes()
        frame=down()
        assert not arena('windowFocus',focused=False)['focused']
        arena('touchDown',target=clear,at=frame,error='window has no focus')
        assert arena('windowFocus',focused=True)['focused']
        frame=down()
        cancelled=arena('cancelTouch',target=clear,at=frame)
        assert 'held' not in cancelled and cancelled['tree']['search'][2]=='Rékie 🏀'
        frame=down()
        up=arena('touchUp',target=clear,at=frame,until={'id':'search','value':''})
        assert up['pressed'] and clear not in up['tree']
        shot('released')
        rows=logs()
        assert [s.split()[2:4] for s in rows if s.startswith('source iconEdge')]==(
            [['action=0','clicks=0'],['action=3','clicks=0']]*7+
            [['action=0','clicks=0'],['action=1','clicks=1']])
        assert [s.split()[-1] for s in rows if s.startswith('source Android responder presses')]==['0']*7+['1']
        edges=[int(s.split('ns=')[1]) for s in rows if s.startswith('source iconEdge')]
        assert edges==sorted(edges)
        emitted=[json.loads(s.split('edge ')[1])[0] for s in rows if s.startswith('source TouchEventEmitter edge')]
        assert [k for k,_ in emitted]==['touchStart','touchCancel']*7+['touchStart','touchEnd']
        for i,((name,event),ns) in enumerate(zip(emitted,edges)):
            assert abs(event['timestamp']-ns/1e6)<1e-5
            assert event['target']==emitted[i-i%2][1]['target']
            assert len(event['touches'])==int(name=='touchStart')
        signals=[s.split()[-1] for s in rows if s.startswith('source AppState.js ')]
        assert signals==['blur','background','active','focus']*5+['blur','focus'],signals
        windows=[s for s in rows if s.startswith('source Android window focused=')]
        assert windows==['source Android window focused=0 editor=1','source Android window focused=1 editor=1']*6,windows
        callbacks=[s.split()[-1] for s in rows if s.startswith(('source Android window observer','source AppState.js '))]
        assert callbacks==['false','blur','background','true','active','focus']*5+['false','blur','true','focus'],callbacks
        paused=False
        for row in rows:
            if row=='source mountedClock pause':
                assert not paused
                paused=True
            elif row=='source mountedClock resume':
                assert paused
                paused=False
            elif paused: assert not row.startswith('source mountedOpacity')
        assert not paused and rows.count('source mountedClock pause')==5
    finally:
        (out/'hold.json').write_text(json.dumps(logs(),indent=2))
