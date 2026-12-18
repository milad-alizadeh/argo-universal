"""Press and measure Argo's kit as React Native's own code does, via the device protocol."""
import json,shutil,subprocess,sys,tempfile,time
from pathlib import Path
from picture import Picture

out=Path(tempfile.mkdtemp(dir='.local/matched',prefix='android-argo-compose-views-'))
print(out,flush=True)
device=subprocess.Popen([sys.executable,'device.py'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
times={}

def call(op,name=None,error=None,**kw):
    begin=time.perf_counter_ns()
    print(json.dumps(dict(op=op,app='argo',full=True,**kw)),file=device.stdin,flush=True)
    result=json.loads(device.stdout.readline())
    elapsed=(time.perf_counter_ns()-begin)/1e6
    if name: times[name]=round(elapsed,2)
    if op!='logs':
        with (out/'raw.jsonl').open('a') as stream:
            print(json.dumps(dict(op=op,args=kw,ms=elapsed,reply=result)),file=stream)
    assert result.get('error')==error,(op,kw,result)
    return result

def capture(name):
    path=out/(name+'.png')
    shutil.copy(call('screenshot',source='composeWindow')['file'],path)
    return Picture(path)

try:
    call('open','launch_ms')
    # Five labels need more than 240 dp: the row measures them, then folds the last two into "+2".
    folded=call('wait',until={'id':'test.labels','value':'Bug, Needs triage, Android, +2'})['tree']
    assert folded['button.add'][1:3]==['Add','Pressed 0'],folded
    start=capture('start')
    for count in (1,2):
        pressed=call('tap','press_%d_ms'%count,target='button.add',until={'id':'button.add','contains':'Pressed %d'%count})['tree']
        assert pressed['test.note'][2]=='Opened 0. Read more',pressed
    assert capture('pressed')!=start
    opened=call('tap','link_ms',target='link.read-more',until={'id':'test.note','value':'Opened 1. Read more'})['tree']
    assert opened['button.add'][2]=='Pressed 2',opened
    capture('opened')
    logs=call('logs')
    assert not [line for line in logs['errors'] if 'Error' in line],logs['errors']
    lines=logs['logs']
    (out/'logs.json').write_text(json.dumps(lines,indent=1))
    for source in ('src/private/renderer/events/dispatchNativeEvent.js','Libraries/Components/View/View.js',
                   'Libraries/Components/Pressable/Pressable.js','Libraries/Pressability/Pressability.js'):
        assert 'source react-native/'+source in lines,source
    # One touch grants the responder once and releases it once, and a phone focuses nothing by itself.
    granted=[line.split()[-1] for line in lines if line.startswith('source Fabric responder ')]
    assert granted==['true','false']*3,granted
    assert not [line for line in lines if line.startswith('source React event topFocus')]
    device.stdin.close()
    assert device.wait(timeout=170)==0
    print(times)
    print('PASS argo compose views')
finally:
    if device.poll() is None:
        device.stdin.close()
        device.wait(timeout=170)
