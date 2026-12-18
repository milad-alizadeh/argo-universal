"""Start a fresh local phone without spending a ticket or registering a device."""
from pathlib import Path
import json,os,subprocess,shutil,tempfile,time

os.chdir(Path(__file__).resolve().parent.parent)
out=Path(tempfile.mkdtemp(prefix='unpaired-',dir='.local/matched'))
print(out,flush=True)
assert Path(os.environ['PROBE_SOURCE'],'revision').read_text().strip()=='1dd85ba48ed250626aad988ad9d94e4f1f8be156'
start=time.perf_counter_ns()
p=subprocess.Popen(['bash','run.sh','--paired','--agent'],text=True,stdin=subprocess.PIPE,
    stdout=subprocess.PIPE,env=dict(os.environ,PROBE_FIRST_SCREEN='1',PROBE_ACK='1'))

def request(op,error=None,**params):
    t=start if op=='launch' else time.perf_counter_ns()
    print(json.dumps(dict(op=op,full=True,timeout_ms=9500,**params)),file=p.stdin,flush=True)
    raw=p.stdout.readline()
    response=json.loads(raw)
    end=time.perf_counter_ns()
    if response.get('error')!=error:
        if op!='logs':
            logs=request('logs')
            print(logs['errors'][-13:],logs['logs'][-8:],flush=True)
        raise RuntimeError((op,response))
    ack=response.get('accepted_ns')
    row=dict(op=op,error=error,keyboard=response.get('keyboard'),owner=response.get("focus"),registered=response.get("registered"),target=params.get('target'),bytes=len(raw.encode()),wall_ms=(end-t)/1e6,ack_ms=(ack[-1]-t)/1e6 if ack else None,
             tree=response.get('tree'),frame=response.get('frame'))
    with (out/'trace.jsonl').open('a') as f:print(json.dumps(row),file=f)
    return response

def capture(name):
    path=Path(request('screenshot')['file'])
    assert path==Path('.local/agent.png').resolve()
    shutil.copyfile(path,out/name)

try:
    key='button.enter-code-instead'
    first=request('launch',until=dict(id=key,enabled=True))
    assert 'button.continue' in first['tree']
    capture('first.png')
    next_page=request('tap',target=key,until=dict(id='code'))
    assert 'address' in next_page['tree']
    assert next_page['tree']['code'][3]==0
    capture('enter.png')
    request('focus',target='address',until=dict(id='focus',value='address'))
    address='127.0.0.1:4101'
    entered=request('type',target='address',text=address,until=dict(id='address',value=address))
    assert entered['tree']['address'][2]==address and entered['tree']['code'][2]==''
    assert entered['tree']['code'][3]==-1
    capture('address.png')
    if os.getenv('PROBE_EXPO_ADDRESS')=='1':
        result=request('return',target='address',at=entered['frame'])
        assert result['tree']['address'][2]==address and result['tree']['code'][2]==''
        capture('return.png')
    request('focus',target='code',until=dict(id='focus',value='code'))
    changed=request('type',target='code',text='23')
    assert changed['tree']['code'][2:4]==['23',2]
    assert changed['tree']['address'][2]==address
    capture('digits.png')
    logs=request('logs')['logs']
    relevant=[line for line in logs if 'source Expo TextField' in line or 'field-text.ios' in line or 'TextField/index.tsx' in line or 'code-field.tsx' in line or 'source Fabric event' in line or 'source RN field' in line]
    (out/'events.txt').write_text('\n'.join(relevant)+'\n')
    assert any('code-field.tsx' in line for line in relevant)
    events=[line.split()[3] for line in relevant if 'source Fabric event' in line]
    if os.getenv('PROBE_EXPO_ADDRESS')=='1':
        for source in ['field-text.ios.tsx','TextField/index.tsx','Expo TextFieldView.swift mounted']:
            assert any(line.endswith(source) for line in relevant),source
        assert events[:4]==['topFocus','topBlur','topFocusChange','topTextChange'],events
        assert sorted(events[4:6])==['topFocus','topFocusChange'],events
        assert events[6:]==['topChange','topChange'],events
        assert [line for line in relevant if line.startswith('source Expo TextField focus')]==[
            'source Expo TextField focus true','source Expo TextField focus false']
        assert relevant.count('source Expo TextField return observed')==1
        assert relevant.count('source Expo TextField change')==1
        assert relevant.count('source RN field change')==2
        assert changed['tree']['focus'][1]=='code' and changed['tree']['address'][3]=='idle'
        assert result['tree']['focus'][1]=='address'
    else:
        assert events==['topFocus','topBlur','topFocus','topChange','topChange']
        assert relevant.count('source RN field change')==3
    if os.getenv('PROBE_EXPO_ADDRESS')=='1':
        from keyboard_case import test_ownership
        test_ownership(request,capture,out,address)
    print('PASS')
finally:
    p.stdin.close()
    p.wait(timeout=10)
