"""Press retention checks for a real Arena history delete button."""
import json
from modal_driver import call, capture, device, out, samples

key='button.historylistitem-delete-'
target=key+'basketball'
try:
    call('open')
    call('tap',target='button.homescreen-searchboxbutton',until={'all':[
        {'id':'focus','value':'search'},{'id':'keyboardInset','value':'300'},
        {'id':target,'enabled':True}]})
    ax=call('accessibility')
    button=next(e for e in ax['elements'] if e['id']=='historyListItem-delete-basketball')
    assert button['bounds'][2:]==[30,30]
    capture('before')
    before=call('inspect')
    frame=before['frame']
    call('moveTouch','stale frame',target=target,at=0,offsets=[[0,0]])
    for bad in ([],[[None,1]],[[0,0]]*33):
        call('moveTouch','invalid touch offsets',target=target,at=frame,offsets=bad)
    call('moveTouch','invalid contact or missing responder',target=target,at=frame,offsets=[[100,0]])
    # Left edge is 15pt from center plus RN's default 20pt press retention.
    # Moving down 50 lands on the adjacent delete button, which must not fire.
    for path in [[[-35,0]],[[0,50]],[[-65,0],[0,0],[0,50]]]:
        r=call('moveTouch',target=target,at=frame,offsets=path)
        assert not r['pressed'] and r['frame']==frame and r['tree']==before['tree']
    capture('outside')
    assert (out/'outside.png').read_bytes()==(out/'before.png').read_bytes()
    assert not any(s.startswith('source local history') for s in call('logs'))
    r=call('moveTouch',target=target,at=frame,offsets=[[0,50],[-34,0]],until={'id':key+'local','enabled':True})
    assert r['pressed'] and target not in r['tree'] and key+'rookie' in r['tree']
    assert r['tree'][key+'local'][3]==before['tree'][target][3]
    capture('reentered')
    assert call('keyboard')['focus']=='search'
    assert [s for s in call('logs') if s.startswith('source local history')]==['source local history ["rookie","local"]']
finally:
    diagnostics=call('logs')
    (out/'callbacks.json').write_text(json.dumps([s for s in diagnostics if s.startswith(
        ('source TouchEventEmitter','source Fabric responder','source native measure','source Fabric event','source Pressability','source local history'))],indent=2))
    device.stdin.close()
    assert device.wait(timeout=15)==0
signals=[s.split()[2] for s in diagnostics if s.startswith('source Pressability')]
moves=[s for s in signals if s.endswith('_PRESS_RECT')]
assert moves==['LEAVE_PRESS_RECT']*3+['ENTER_PRESS_RECT','LEAVE_PRESS_RECT','LEAVE_PRESS_RECT','ENTER_PRESS_RECT'],moves
assert signals.count('RESPONDER_GRANT')==signals.count('RESPONDER_RELEASE')==5
print('PASS',samples)
