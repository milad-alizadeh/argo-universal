"""Private appearance preference on the existing local-only paired fixture."""
import json, os, shutil, subprocess, tempfile, time, uuid
from pathlib import Path
os.chdir(Path(__file__).resolve().parent.parent)
assert Path(os.environ['PROBE_SOURCE'],'revision').read_text().strip()=='1dd85ba48ed250626aad988ad9d94e4f1f8be156'
out=Path(tempfile.mkdtemp(dir='.local/matched',prefix='appearance-'))
print(out,flush=True)
trial='appearance-'+uuid.uuid4().hex
key='picker.appearance'
def launch(n,initial,choices):
    proc=subprocess.Popen(['bash','run.sh','--paired','--agent'],env=dict(os.environ,
        PROBE_ACK='1',PROBE_APPEARANCE=trial,PROBE_SURFACE='1'),text=True,stdin=subprocess.PIPE,stdout=subprocess.PIPE)
    def call(op,**args):
        request=dict(op=op,full=True,timeout_ms=8000,**args)
        wire=json.dumps(request)
        start=time.perf_counter_ns()
        print(wire,file=proc.stdin,flush=True)
        raw=proc.stdout.readline()
        r=json.loads(raw)
        end=time.perf_counter_ns()
        if op!='logs':
            with (out/'raw.jsonl').open('a') as f:
                print(json.dumps(dict(process=n,request=request,wall_ms=(end-start)/1e6,result=r)),file=f)
            assert 'error' not in r,r
        return r
    def system(value,expect):
        before=call('inspect')
        result=call('systemAppearance',at=before['frame'],value=value)
        choice=before['tree']['appearance'][1]
        assert result['changed']==expect and result['tree']['appearance'][1]==choice,result
        assert result['tree']['colorScheme'][1]==(value if choice=='system' else choice)
        if not expect:
            assert result['tree']==before['tree'] and result['frame']==before['frame']
        return result
    def capture(name):
        shutil.copy(call('screenshot')['file'],out/(name+'.png'))
    def check(r,value):
        assert r['tree'][key][2]==value.title() and r['tree']['appearance'][1]==value,r
        assert [opt['tag'] for opt in r['tree'][key][4]]==['system','light','dark']
        ax=call('accessibility')['elements']
        row=next(item for item in ax if item['label']=='Appearance')
        assert row['value']==value.title() and row['role']=='AXPopUpButton',row
    try:
        r=call('launch',until=dict(id=key,enabled=True))
        check(r,initial)
        capture(str(n)+'-'+initial)
        if n==1:
            check(system('dark',True),'system')
            capture('adaptive-dark')
            system('dark',False)
            call('tap',target='button.composer',until=dict(id='picker.auto-compact',enabled=True))
            capture('adaptive-composer-dark')
            system('light',True)
            capture('adaptive-composer-light')
            system('dark',True)
            check(call('back',until=dict(id=key,enabled=True)),'system')
            capture('adaptive-return')
        if n==2:
            system('dark',False)
            capture('forced-light')
        if n==4:
            system('dark',False)
            system('light',False)
            capture('forced-dark')
        for choice in choices:
            r=call('choose',target=key,value=choice,until=dict(id=key,value=choice.title()))
            check(r,choice)
            capture(str(n)+'-'+choice)
        if n==3:
            call('tap',target='button.composer',until=dict(id='picker.auto-compact',enabled=True))
            capture('composer-dark')
            check(call('back',until=dict(id=key,enabled=True)),'dark')
    finally:
        logs=call('logs')
        proc.stdin.close()
        proc.wait(timeout=10)
        if logs['errors']:print(logs['errors'][-10:])
        trace=[s for s in logs['logs'] if s.startswith(('source encrypted system.info','source Expo PickerView','source persisted theme-choice','source Uniwind adapter','source RCTAppearance','source Appearance.js','source Fabric event topSelectionChange','source picker menu','source StackRouter'))]
        (out/(str(n)+'.json')).write_text(json.dumps(trace,indent=2))
    expected={1:['dark','light','dark','light'],2:['dark'],3:['dark'],4:['dark','light'],5:[]}[n]
    for origin in ('source RCTAppearance appearanceChanged ','source Appearance.js change '):
        assert [line[len(origin):] for line in trace if line.startswith(origin)]==expected,trace
    assert any('encrypted system.info' in s for s in trace),trace
    assert trace.count('source persisted theme-choice')==len(choices),trace
    assert sum('topSelectionChange' in s for s in trace)==len(choices),trace

launch(1,'system',['light'])
launch(2,'light',['dark'])
launch(3,'dark',[])
launch(4,'dark',['system'])
launch(5,'system',[])
assert (out/'adaptive-composer-dark.png').read_bytes()!=(out/'adaptive-composer-light.png').read_bytes()
for left,right in [('adaptive-dark','adaptive-return'),('adaptive-composer-dark','composer-dark'),('forced-light','1-light'),('forced-dark','2-dark'),('2-dark','3-dark'),('1-light','2-light'),('4-system','5-system'),('1-system','5-system')]:
    assert (out/(left+'.png')).read_bytes()==(out/(right+'.png')).read_bytes()
# The frame at 2x excludes the page title. Catch a blank or low-contrast symbol.
for theme in ('light','dark'):
    pixels=subprocess.check_output(['ffmpeg','-loglevel','error','-i',str(out/f'adaptive-composer-{theme}.png'),
        '-vf','crop=88:88:16:0,format=gray','-f','rawvideo','-'])
    assert len(pixels)==88*88
    contrast=sum(abs(p-pixels[0])>100 for p in pixels)
    assert contrast>100,(theme,contrast)
    print(theme,contrast)
print('PASS')
