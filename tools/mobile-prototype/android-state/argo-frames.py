"""Observe a real Compose switch during the first mount after a touch."""
import json,os,shutil,subprocess,sys,tempfile
from pathlib import Path

out=Path(tempfile.mkdtemp(dir='.local/matched',prefix='android-frames-')).resolve()
print(out,flush=True)
device=subprocess.Popen([sys.executable,'device.py'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,
                        env=dict(os.environ,PROBE_FRAME_DIR=str(out)),text=True)
def call(op,**kw):
    request=dict(op=op,app='argo',full=True,**kw)
    print(json.dumps(request),file=device.stdin,flush=True)
    reply=json.loads(device.stdout.readline())
    if op!='logs':
        with (out/'trace.jsonl').open('a') as f:
            print(json.dumps([request,reply]),file=f)
    assert 'error' not in reply,reply
    return reply

def shot(name):
    shutil.copy(call('screenshot',source='composeWindow')['file'],out/name)

key='switch.follow-up-suggestions'
try:
    call('open')
    state=call('tap',target='button.composer',until={'all':[{'id':key,'enabled':True},{'id':'button.auto-compact'}]})
    first=state['tree'][key][2]
    assert first in ('true','false') and state['tree'][key][3]==192,state
    shot('before.png')
    (out/'next-mount').touch()
    target='false' if first=='true' else 'true'
    changed=call('tap',target=key,until={'id':key,'value':target})
    shot('after.png')
    assert changed['tree'][key][2]==target
    reverse=out/'reverse'
    reverse.mkdir()
    forward=out/'forward'
    forward.mkdir()
    for image in out.glob('frame-*.png'):
        image.rename(forward/image.name)
    (out/'next-mount').touch()
    restored=call('tap',target=key,until={'id':key,'value':first})
    assert restored['tree']==state['tree']
    shot('restored.png')
    logs=call('logs')['logs']
    frames=[list(map(int,s.split()[2:])) for s in logs if s.startswith('source Android.frame ')]
    assert len(frames)==108,len(frames)
    for image in out.glob('frame-*.png'):
        image.rename(reverse/image.name)
    for image in forward.glob('frame-*.png'):
        image.rename(out/image.name)
    forward.rmdir()
    for folder,batch in ((out,frames[:54]),(reverse,frames[54:])):
        (folder/'frames.json').write_text(json.dumps(batch))
        assert [f[0] for f in batch]==list(range(-6,48)),batch
        assert f'source Android.handoff {batch[5][1]}' in logs
        assert all(b[1]-a[1]==16666667 for a,b in zip(batch,batch[1:]))
    for old,new in [('after','before'),('restored','after')]:
        shutil.copy(out/(old+'.png'),reverse/(new+'.png'))
    assert [s.split()[-1] for s in logs if s.startswith('source Activity.dispatchTouchEvent ')]==['0','1']*3
finally:
    device.stdin.close()
    assert device.wait(timeout=20)==0
for folder in (out,reverse):
    subprocess.run([sys.executable,'android-state/frame-diff.py',str(folder)],check=True)
subprocess.run([sys.executable,'android-state/motion-review.py',str(out)],check=True)
