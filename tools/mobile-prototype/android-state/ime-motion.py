"""Step the Android inset clock through focus and Back in the real Argo code form."""
import json, os, shutil, subprocess, sys, tempfile, time
from pathlib import Path
from ime_review import report

out=Path(tempfile.mkdtemp(dir='.local/matched',prefix='android-ime-motion-'))
print(out,flush=True)
mirror=Path('.local/compose-frame.png')
def stamp():
    return mirror.stat().st_mtime_ns if mirror.exists() else None
before=stamp()
device=subprocess.Popen([sys.executable,'device.py'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)

def call(op,**kw):
    command=dict(op=op,app='argo',full=True,timeout_ms=10000,**kw)
    started=time.perf_counter_ns()
    print(json.dumps(command),file=device.stdin,flush=True)
    raw=device.stdout.readline()
    elapsed=(time.perf_counter_ns()-started)/1e6
    result=json.loads(raw)
    if op!='logs':
        with (out/'actions.jsonl').open('a') as f:
            print(json.dumps(dict(command=command,wall_ms=elapsed,bytes=len(raw.encode()),reply=result)),file=f)
    if 'error' in result:
        raise RuntimeError(str(result['error'])[:300])
    return result

def sweep(direction,reply):
    for tick in range(19):
        if tick:
            for retry in range(5):
                try:
                    reply=call('imeStep',at=reply['frame'])
                    break
                except RuntimeError as exc:
                    if str(exc)!='stale frame' or retry==4: raise
                    refreshed=call('inspect')
                    assert refreshed['tree']['imeMotion']==reply['tree']['imeMotion']
                    reply=refreshed
        tree=reply['tree']
        phase=direction+'-'+str(tick)+('-end' if tick==18 else '-progress')
        print(phase,tree.get('imeMotion'),tree['keyboardInset'][1],tree['button.connect'][3],flush=True)
        assert tree['imeMotion'][1]==phase
        assert tree['input.code'][4]=='focused'
        if tick in (0,2,5,9,18):
            shot=call('screenshot',source='composeWindow')
            reply=call('inspect')
            assert reply['tree']['imeMotion'][1]==phase
            shutil.copy(shot['file'],out/(phase+'.png'))
    return reply

opened=None
try:
    opened=call('open')
    entered=call('tap',target='button.enter-code-instead',until={'id':'imeMotion','value':'show-0-progress'})
    shown=sweep('show',entered)
    assert shown['tree']['keyboardInset'][1]=='606'
    typed=call('type',target='input.code',text='482',until={'id':'input.code','value':'482'})
    back=call('hardwareBack',at=typed['frame'],until={'id':'imeMotion','value':'hide-0-progress'})
    hidden=sweep('hide',back)
    assert hidden['tree']['keyboardInset'][1]=='0' and hidden['tree']['input.code'][2]=='482'
    assert 'button.address' in hidden['tree']
finally:
    try:
        log=call('logs') if opened else {'logs':[],'errors':[]}
        lines=[s for s in log['logs'] if s.startswith(('source IME.','source IME consumed','source WindowInsets.ime'))]
        (out/'callbacks.json').write_text(json.dumps(lines,indent=2))
        print(lines[-4:],flush=True)
        for msg in log['errors']:
            if not msg.startswith('logAndroidFramework') and ('Exception' in msg or 'Error:' in msg): print(msg[:180])
    finally:
        device.stdin.close()
        device.wait(timeout=20)

summary=report(out)
summary['mirror_changed']=before!=stamp()
summary['native_only']=os.getenv('PROBE_NATIVE_WINDOW_ONLY')=='1'
assert summary['mirror_changed']!=summary['native_only']
(out/'summary.json').write_text(json.dumps(summary,indent=2))
print('PASS',summary)
