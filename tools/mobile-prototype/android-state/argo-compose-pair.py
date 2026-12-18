"""Drive Argo's real Add a Server pages on a phone that never paired."""
import os,json,shutil,subprocess,sys,tempfile,time
from pathlib import Path
from picture import Picture

Path('.local/matched').mkdir(parents=True,exist_ok=True)
out=Path(tempfile.mkdtemp(dir='.local/matched',prefix='android-argo-pair-'))
print(out,flush=True)
device=subprocess.Popen([sys.executable,'device.py'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
times={}

def call(op,name=None,error=None,**kw):
    begin=time.perf_counter_ns()
    print(json.dumps(dict(op=op,app='argo',full=True,**kw)),file=device.stdin,flush=True)
    result=json.loads(device.stdout.readline())
    if name: times[name]=round((time.perf_counter_ns()-begin)/1e6,2)
    if op!='logs':
        with (out/'raw.jsonl').open('a') as stream:
            print(json.dumps(dict(op=op,args=kw,ms=(time.perf_counter_ns()-begin)/1e6,reply=result)),file=stream)
    if result.get('error')!=error and op=='type':
        print('state after failed type',call('inspect')['tree'],flush=True)
    assert result.get('error')==error,(op,kw,result)
    return result

def capture(name):
    path=out/(name+'.png')
    shutil.copy(call('screenshot',source='composeWindow')['file'],path)
    return Picture(path)

code,text,address='input.code','input.text','button.address'
try:
    first=call('open','launch_ms')['tree']
    assert first['button.enter-code-instead'][1]=='Enter code instead',first
    capture('add-a-server')
    # The page focuses its code field as it opens, through React Native's own autoFocus.
    page=call('tap','enter_code_ms',target='button.enter-code-instead',until={'id':code,'enabled':True})['tree']
    assert page[code][2]=='' and page[code][4]=='focused',page
    empty=capture('empty')
    # One commit per digit through the focused view's input connection; CodeField keeps digits only.
    typed=call('type','three_digits_ms',target=code,text='4a82',until={'id':code,'value':'482'})['tree']
    assert typed[code][2]=='482'
    assert capture('digits')!=empty
    call('type',target=code,replace=[0,4],text='1',error='invalid replacement range')
    call('type','delete_ms',target=code,replace=[1,2],text='',until={'id':code,'value':'42'})
    capture('deleted')
    call('type','insert_ms',target=code,replace=[1,1],text='8',until={'id':code,'value':'482'})
    if os.getenv('PROBE_IME_PX'):
        visible=call('inspect')
        assert visible['tree']['keyboardInset'][1]==os.environ['PROBE_IME_PX']
        assert visible['tree']['button.connect'][3]<1704-int(os.environ['PROBE_IME_PX'])
        assert address not in visible['tree'],visible
        hidden=call('hardwareBack','ime_back_ms',at=visible['frame'],until={'id':address,'enabled':True})
        assert hidden['tree']['keyboardInset'][1]=='0' and hidden['tree'][code][4]=='focused'
        capture('dismissed')
    # Expo UI's dialog holds a draft in a state both sides share. Cancel drops it.
    opened=call('tap','dialog_ms',target=address,until={'id':text})['tree']
    assert opened[text][4]=='focused' and (set(opened)-{'keyboardInset'})=={'screen',text,'button.ok','button.cancel','window.outside'},opened
    call('type',target=text,text='no',until={'id':text,'value':'no'})
    call('tap',target='button.cancel',until={'id':code})
    def reveal_address():
        if not os.getenv('PROBE_IME_PX'):return
        current=call('inspect')
        if current['tree']['keyboardInset'][1]!='0':
            call('hardwareBack',at=current['frame'],until={'id':address,'enabled':True})
    reveal_address()
    again=call('tap',target=address,until={'id':text})['tree']
    assert again[text][2]=='',again
    call('type','address_ms',target=text,text='mac.local',until={'id':text,'value':'mac.local'})
    capture('address')
    call('type','replace_ms',target=text,replace=[0,3],text='test',until={'id':text,'value':'test.local'})
    capture('replacement')
    call('type',target=text,replace=[0,4],text='mac',until={'id':text,'value':'mac.local'})
    capture('address-restored')
    call('tap',target='button.ok',until={'id':code})
    reveal_address()
    kept=call('tap',target=address,until={'id':text})['tree']
    assert kept[text][2]=='mac.local',kept
    closed=call('tap',target='button.cancel',until={'id':code})['tree']
    # A dialog took the focus and gave it back: the code is still there and still takes keys.
    assert closed[code][2]=='482',closed
    # The caret remains just after the inserted 8, including across the dialog.
    call('type',target=code,text='9',until={'id':code,'value':'4892'})
    call('type',target=code,replace=[4,4],text='15',until={'id':code,'value':'489215'})
    capture('code')
    call('tap',target='button.scan-instead',until={'id':'button.enter-code-instead'})
    logs=call('logs')['logs']
    if os.getenv('PROBE_IME_PX'):
        insets=[s for s in logs if s.startswith(('source WindowInsets.ime','source IME consumed'))]
        (out/'insets.json').write_text(json.dumps(insets,indent=2))
        assert 'source IME consumed Back' in insets and insets[-1]=='source WindowInsets.ime 0',insets
    edits=[s for s in logs if s.startswith('source InputConnection edit ')]
    (out/'edits.json').write_text(json.dumps(edits))
    assert len(edits)==5,edits
    for source in ('Libraries/Components/TextInput/TextInput.js','Libraries/Text/Text.js','ReactTextInputManager'):
        assert any(source in line for line in logs),source
    (out/'times.json').write_text(json.dumps(times))
    print('PASS',json.dumps(times))
finally:
    device.stdin.close()
    device.wait(timeout=20)
