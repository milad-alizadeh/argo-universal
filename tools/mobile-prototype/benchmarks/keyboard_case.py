"""Use framework registration and visible field callbacks as independent checks."""
def test_ownership(request,capture,out,address):
    def check(owner,mounted=True):
        r=request('keyboard')
        assert r['softKeyboard']=='unsupported' and r['reportedVisible'] is False and r['metrics'] is None
        assert r['registered']==dict(address=mounted,code=mounted) and r['focus']==owner,r
        return r['frame']

    initial=check('code')
    dismissed=request('dismissKeyboard',at=initial)
    assert dismissed['tree']['focus'][1]=='none'
    check('none')
    request('dismissKeyboard',error='no focused input')
    request('restoreKeyboard',at=initial,error='stale frame')
    for _ in range(5):
        restored=request('restoreKeyboard')
        assert restored['keyboard']['focus']=='address'
        assert restored['tree']['address'][2:]==[address,'focused']
        assert restored['tree']['code'][2:4]==['23',-1]
        frame=check('address')
        hidden=request('dismissKeyboard',at=frame)
        assert hidden['keyboard']['focus']=='none'
        assert hidden['tree']['focus'][1]=='none' and hidden['tree']['address'][3]=='idle'
        check('none')
    request('restoreKeyboard')
    check('address')
    capture('restored.png')
    request('tap',target='button.scan-instead',until={'id':'button.enter-code-instead'})
    check('none',False)
    capture('removed.png')
    request('tap',target='button.enter-code-instead',until={'id':'focus','value':'code'})
    check('code')
    request('dismissKeyboard')
    check('none')
    request('restoreKeyboard',error='keyboard command unavailable')
    check('none')
    logs=request('logs')['logs']
    events=[s for s in logs if s.startswith(('source keyboard','source Expo TextField','source Fabric event','source RN field')) or '/keyboard/' in s]
    (out/'ownership.txt').write_text('\n'.join(events)+'\n')
    for event in ('keyboardDidShow','keyboardDidHide'):
        assert 'source keyboard observer '+event in events
    for name in ('TextInputState','dismissKeyboard','Keyboard'):
        assert 'source keyboard module '+name in events
    assert events.count('source keyboard command focusAddress')==6,events
    assert events.count('source keyboard command blurCode')==2
    assert events.count('source keyboard command blurAddress')>=5
