"""Open Argo's other Settings pages, each drawn from the app's own source, via the device protocol."""
import json,os,shutil,subprocess,sys,tempfile,time
from pathlib import Path

out=Path(os.environ.get('PROBE_OUT') or tempfile.mkdtemp(dir='.local/matched',prefix='android-argo-compose-pages-'))
out.mkdir(exist_ok=True)
print(out,flush=True)
device=subprocess.Popen([sys.executable,'device.py'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
times={}

def call(op,name=None,**kw):
    begin=time.perf_counter_ns()
    print(json.dumps(dict(op=op,app='argo',full=True,**kw)),file=device.stdin,flush=True)
    result=json.loads(device.stdout.readline())
    if name: times[name]=round((time.perf_counter_ns()-begin)/1e6,2)
    assert result.get('error') is None,(op,kw,result)
    return result

# Each page, and what is on it once the Server has answered.
pages={
    'agent-access':('Agent access',{'id':'switch.agent-access-to-argo','value':'true','enabled':True}),
    'conversation':('Conversation',{'id':'switch.conversations'}),
    'accounts':('Accounts',{'id':'back'}),
    'connection':('Connection',{'id':'back'}),
}

try:
    settings=call('open','launch_ms')['tree']
    for page,(title,until) in pages.items():
        tree=call('tap',page+'_ms',target='button.'+page,until=until)['tree']
        assert tree['screen'][1]==title,tree['screen']
        # Values the Server sends after the page is up.
        time.sleep(1)
        inspected=call('inspect')
        shutil.copy(call('screenshot',source='composeWindow')['file'],out/f'settings-{page}.png')
        back=call('hardwareBack',at=inspected['frame'],until={'id':'button.composer'})['tree']
        assert back==settings,(page,back)
    device.stdin.close()
    assert device.wait(timeout=60)==0
    print('PASS',json.dumps(times))
finally:
    if device.poll() is None: device.kill()
