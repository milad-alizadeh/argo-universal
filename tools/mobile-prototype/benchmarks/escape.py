"""Mounted accessibility escape with a real Search History listener."""
import json
from statistics import median
from modal_driver import call, capture, device, out, samples

target='searchBox-textInput'
try:
    home=call('open')['tree']
    initial=call('accessibility')
    assert not any(e['escape'] for e in initial['elements'])
    call('escape','accessibility escape unavailable',target='menuButton',at=initial['frame'])
    capture('before')
    for i in range(6):
        entered=call('tap',target='button.homescreen-searchboxbutton',until={'all':[
            {'id':'focus','value':'search'},{'id':'keyboardInset','value':'300'},
            {'id':'button.historylistitem-delete-local','enabled':True}]})
        assert entered['tree']['screen'][1]=='SearchHistory'
        modal=call('accessibility')
        fields={e['id']:e for e in modal['elements']}
        assert fields[target]['escape'] and fields[target]['role']=='AXTextField'
        assert 'menuButton' not in fields and 'search-history-modal-background-dismiss' not in fields
        if i==0:
            capture('modal')
            call('accessibility','stale frame',at=initial['frame'])
            call('escape','stale frame',target=target)
            call('escape','stale frame',target=target,at=initial['frame'])
            call('escape','missing or ambiguous accessible name',target='menuButton',at=modal['frame'])
            assert call('accessibility')['elements']==modal['elements']
        r=call('escape',target=target,at=modal['frame'],until={'all':[
            {'id':'screen','value':'HomeScreen'},{'id':'button.menubutton','enabled':True}]})
        assert r['tree']==home,r
        keyboard=call('keyboard')
        assert not keyboard['reportedVisible'] and not keyboard['registered']['search'] and keyboard['metrics'] is None
        assert call('accessibility')['elements']==initial['elements']
    capture('after')
    assert (out/'after.png').read_bytes()==(out/'before.png').read_bytes()
    print('first ms',samples[0],'warm median ms',median(samples[1:]),'raw',samples)
finally:
    logs=[s for s in call('logs') if s.startswith(('source BaseViewEventEmitter','source Fabric event','source RCTKeyboardObserver'))]
    (out/'callbacks.json').write_text(json.dumps(logs,indent=2))
    device.stdin.close()
    assert device.wait(timeout=15)==0
for native,js in [('accessibilityEscape','topAccessibilityEscape'),('JSI layout','topLayout')]:
    tags=[s.split()[2+len(native.split())] for s in logs if s.startswith('source BaseViewEventEmitter '+native+' ')]
    assert len(tags)==len(set(tags))==6,tags
    assert tags==[s.split()[-1] for s in logs if s.startswith('source Fabric event '+js+' ')],logs
print('PASS')
