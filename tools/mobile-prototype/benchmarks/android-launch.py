"""Negative control for Arena Android intent delivery."""
import json
from modal_driver import call,capture,device,out

try:
    home=call('open')['tree']
    profile=call('tap',target='button.menubutton',until={'id':'screen','value':'ProfileScreen'})
    assert 'button.profilerow-languageregionscreen' not in profile['tree']
    labels=call('accessibility',target='androidLabels',at=profile['frame'])['elements']
    names=[n['text'] for n in labels]
    assert 'Settings and Tools' in names and 'Language & Region' not in names
    capture('without-extra')
    assert call('hardwareBack',at=profile['frame'],until={'id':'button.menubutton','enabled':True})['tree']==home
    logs=call('logs')
    assert 'source MainActivity.getLaunchOptions arena_mobile_app 0' in logs
    assert 'source Platform.android android 36 16' in logs
    assert 'source Android root props arena_mobile_app' in logs
    assert [s.split()[-1] for s in logs if s.startswith('source navigation state ')]==[
        'RootScreen','HomeScreen','ProfileScreen','HomeScreen']
    print('PASS empty launch options')
finally:
    (out/'trace.json').write_text(json.dumps(call('logs'),indent=2))
    device.stdin.close()
    assert device.wait(timeout=20)==0
