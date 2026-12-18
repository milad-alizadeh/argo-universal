"""Local guest flow. Run in tools/mobile-prototype, without connecting to a service."""
import ctypes
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import threading
from time import perf_counter_ns

base = Path('.local/matched')
base.mkdir(exist_ok=True, parents=True)
flow = [json.loads(x) for x in Path('arena/search.jsonl').read_text().splitlines()]
steps = dict(zip(['home','capture','open','type','photo','clear','dismiss','logs'], flow, strict=True))
steps['inspect'] = {'op':'inspect'}
home, cross = steps['open']['target'], steps['clear']['target']
steps['type']['until'] = {'all':[steps['type']['until'],{'id':'search','value':'rookie'}]}
assert steps['type']['text'] == 'rookie'


push_mode = sys.argv[1:2] == ['push']
if push_mode:
    route = [json.loads(x) for x in Path('arena/push.jsonl').read_text().splitlines()]
    steps.update(zip(['home','push','capture','back','logs'], route, strict=True))
    steps['inspect']['full'] = True


def verify_stack(folder, logs):
    events=[line for line in logs if line.startswith(('source stack','source animated progress','source native callback','source navigation ','source NavigationRef.push','source native mount ','source RNSScreen'))]
    (folder/'stack.json').write_text(json.dumps(events,indent=2))
    for direction in ('1','-1'):
        frames=[line.split() for line in events if line.startswith('source stackFrame '+direction+' ')]
        assert len(frames)>1 and float(frames[-1][-1])==1, frames
        assert all(float(x[3])<=float(y[3]) for x,y in zip(frames,frames[1:]))
    states=[e.split()[-1] for e in events if e.startswith('source navigation state ')]
    assert states[-3:]==['HomeScreen','LanguageRegionScreen','HomeScreen'],states
    assert events.count('source NavigationRef.push LanguageRegionScreen')==1
    callbacks=[tuple(e.split()[-2:]) for e in events if e.startswith('source native callback ')]
    stack=[tuple(e.split()[-2:]) for e in events if e.startswith('source stack ')]
    root=stack[0][0]
    child=next(tag for tag,kind in stack if kind=='WillAppear' and tag!=root)
    expected=[
        (root,'WillAppear'),(root,'Appear'),(root,'Settled'),
        (root,'WillDisappear'),(child,'WillAppear'),(root,'Disappear'),(child,'Appear'),(child,'Settled'),
        (child,'WillDisappear'),(root,'WillAppear'),
        (child,'Dismiss'),(child,'Disappear'),(root,'Appear'),(root,'Settled')
    ]
    verify_standard(events,root,child)
    assert stack==expected,stack
    assert callbacks==[event for event in expected if event[1] not in ('Settled','Dismiss')],callbacks


def verify_standard(events,root,child):
    prefix='source native mount RNSScreenStackView RNSScreenView RNSScreen '
    mounts=[e.removeprefix(prefix) for e in events if e.startswith(prefix)]
    assert mounts==[root+' depth 1',child+' depth 2',child+' depth 1'],mounts
    from progress import verify_progress
    verify_progress(events, root, child)


def capture(window, directory, stop):
    marks = []
    while not stop.is_set():
        name = str(len(marks)) + '.png'
        marks.append((name, perf_counter_ns()))
        subprocess.run(['/usr/sbin/screencapture','-x','-o','-l',window,directory/name],check=True)
    if marks:
        (directory/'frames.txt').write_text(''.join(
            f"file '{name}'\nduration {(end - begin)/1e9}\n"
            for (name,begin),(_,end) in zip(marks, marks[1:] + [('',perf_counter_ns())])))
        subprocess.run(['/opt/homebrew/bin/ffmpeg','-loglevel','error','-f','concat','-i',
                        directory/'frames.txt','-fps_mode','vfr','-pix_fmt','yuv420p',
                        '-vf','pad=ceil(iw/2)*2:ceil(ih/2)*2',directory/'flow.mp4'],check=True)


def rss(pid):
    result=[]
    for i in range(3):
        result.append(int(subprocess.check_output(['/bin/ps','-o','rss=','-p',str(pid)])))
        if i<2:
            pid=int(subprocess.check_output(['/usr/bin/pgrep','-P',str(pid)]))
    return result


def check(step,tree):
    if step in ['home','dismiss','back']:
        assert tree['screen'][1]=='HomeScreen' and tree[home][-1] is not None
    if step in ['open','clear','type']:
        assert tree['screen'][1]=='SearchHistory'
        assert tree['search'][2]==('rookie' if step=='type' else '')
        assert (cross in tree)==(step=='type')
    if step=='push':
        assert tree['screen'][1]=='LanguageRegionScreen'
        assert tree['button.backbutton'][-1] is not None
        assert not any(k.startswith(('button.homescreen-', 'button.tabbar-')) and v[-1] is not None for k,v in tree.items()),tree
    if step=='back':
        assert 'button.backbutton' not in tree
    if step=='open':
        assert tree['focus'][1]=='focused'


def drive(live):
    prefix=('standard-' if push_mode else 'search-')+('live-' if live else 'repeat-')
    folder=Path(tempfile.mkdtemp(prefix=prefix,dir=base))
    print(folder,flush=True)
    stop=threading.Event()
    recorder=None
    tree={}
    process=None
    try:
        commands=sys.stdin if live else ['home','open','type','clear','dismiss','logs']
        if push_mode and not live:
            commands=['home','push','inspect','back','inspect','logs']
        current=None
        with (folder/'results.jsonl').open('w') as output:
            for command in commands:
                step, *args=command.strip().split()
                if step=='exit':
                    break
                if step=='rss':
                    memory=rss(process.pid)
                    print(memory,flush=True)
                    (folder/'rss.json').write_text(json.dumps(memory))
                    continue
                req=json.dumps(steps[step],separators=(',',':'))+'\n'
                begin=perf_counter_ns()
                if step=='home':
                    start=begin
                    process=subprocess.Popen(['/bin/bash','arena/run.sh'],env=dict(os.environ,ARENA_NORMAL='1'),
                                             text=True,stdin=subprocess.PIPE,stdout=subprocess.PIPE)
                process.stdin.write(req)
                process.stdin.flush()
                line=process.stdout.readline()
                end=perf_counter_ns()
                reply=json.loads(line)
                item=dict(step=step,begin_ms=(begin-start)/1e6,end_ms=(end-start)/1e6,
                          ms=(end-begin)/1e6,sent=len(req.encode()),received=len(line.encode()),reply=reply)
                print(json.dumps(item),file=output,flush=True)
                if 'error' in reply:
                    raise RuntimeError(reply['error'])
                tree=reply.get('tree',tree)
                tree.update(reply.get('set',{}))
                for key in reply.get('remove',[]):
                    tree.pop(key,None)
                print(step,item['ms'],tree,flush=True)
                if step in ('push','back'):
                    current=step
                check(current if current and step=='inspect' else step,tree)
                if step=='logs' and push_mode and current=='back':
                    verify_stack(folder,reply['logs'])
                if step=='capture':
                    shutil.copyfile(reply['file'],folder/(args[0]+'.png'))
                if step=='logs' and args==['record']:
                    window=next(x.split()[1] for x in reply['logs'] if x.startswith('surface '))
                    assert window.isdigit()
                    if ctypes.CDLL('/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics').CGPreflightScreenCaptureAccess():
                        recorder=threading.Thread(target=capture,args=(window,folder,stop))
                        recorder.start()
                if step=='logs' and not live:
                    (folder/'rss.json').write_text(json.dumps(rss(process.pid)))
    finally:
        stop.set()
        if recorder:
            recorder.join()
        if process:
            process.stdin.close()
            process.wait(timeout=8)


args=sys.argv[2:] if push_mode else sys.argv[1:]
for _ in range(int(args[0]) if args else 1):
    drive(not args)
