"""Round trip through Expo's SwiftUI binding, Expo JS and Argo state."""
import sys,json, os, pathlib, shutil, statistics, subprocess, time
os.chdir(pathlib.Path(__file__).parent)
out=pathlib.Path('.local')
android='--compose' in sys.argv
prefix='compose' if android else 'toggle'
event='source Compose.toggleable false' if android else 'source ToggleView.onIsOnChange 0'
key='switch.follow-up-suggestions'
t=time.perf_counter_ns()
p=subprocess.Popen(['bash','run.sh','--compose' if android else '--composer','--agent'],stdin=subprocess.PIPE,stdout=subprocess.PIPE)
def call(**r):
    start=time.perf_counter_ns()
    line=json.dumps(r,separators=(',',':')).encode()+b'\n'
    p.stdin.write(line)
    p.stdin.flush()
    response=p.stdout.readline()
    data=json.loads(response)
    elapsed=(time.perf_counter_ns()-start)/1e6
    assert 'error' not in data,data
    return data,[elapsed,len(line),len(response),data['us']/1000]
def capture(name):
    shutil.copyfile(call(op='screenshot')[0]['file'],out/f'{prefix}-{name}.png')
try:
    state,_=call(op='launch',until={'id':key,'value':'true','enabled':True},timeout_ms=10000)
    boot=(time.perf_counter_ns()-t)/1e6
    rss={}
    def visit(pid):
        rss[pid]=int(subprocess.check_output(['ps','-p',str(pid),'-o','rss=']))
        for child in subprocess.run(['pgrep','-P',str(pid)],capture_output=True,text=True).stdout.split():
            visit(int(child))
    visit(p.pid)
    print('rss MiB including Python',sum(rss.values())/1024)
    if "--metrics" not in sys.argv: capture("on")
    samples=[]
    for i in range(52):
        before=time.perf_counter_ns()
        observed,info=call(op='inspect')
        assert observed['tree'][key][2]==('false' if i%2 else 'true')
        expected='true' if i%2 else 'false'
        state,action=call(op='tap',target=key,at=observed['frame'],until={'id':key,'enabled':True,'value':expected})
        assert state['set'][key][2]==expected
        samples.append([(time.perf_counter_ns()-before)/1e6,*action,info[1]+info[2]])
        if i==0:
            if "--metrics" not in sys.argv: capture("off")
            log=call(op='logs')[0]
            assert event in log['logs'] and any('follow-up-suggestions' in l and 'false' in l for l in log['logs'])
    assert not call(op='logs')[0]['errors']
    print('startup',boot)
    for col in zip(*samples[2:]):
        print(statistics.median(col),sorted(col)[47])
    (out/f'{prefix}-metrics.json').write_text(json.dumps(dict(boot=boot,rss_kib=rss,log=log,samples=samples),indent=2))
finally:
    p.stdin.close()
    p.wait(timeout=8)
