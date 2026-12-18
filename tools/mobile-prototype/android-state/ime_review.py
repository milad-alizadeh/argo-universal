"""Check real Android callback order, virtual time, React layout and rendered pixels."""
import json
import math
import statistics
import subprocess
import sys
from pathlib import Path


def require(ok, message):
    if not ok:
        raise ValueError(message)


def button_top(path):
    raw = subprocess.check_output(['ffmpeg','-loglevel','error','-threads','1','-i',str(path),
                                   '-pix_fmt','gray','-f','rawvideo','-'])
    require(len(raw)==786*1704,'unexpected phone size')
    # The left interior of the dark filled Connect button clears its text.
    dark = [y for y in range(800,1656) if raw[786*y+142]<75]
    require(len(dark)==80 and dark[-1]-dark[0]==79,'missing 80 px button')
    return dark[0]


def validate(rows, callbacks, pixel):
    events = [r for r in rows if r['command']['op'] in ('tap','imeStep','hardwareBack')
              and 'error' not in r['reply']]
    require(len(events)==38,'expected two complete sweeps')
    require(callbacks.count('source IME consumed Back')==1,'keyboard must consume Back')
    steps = [line.split()[1:] for line in callbacks if line.startswith('source IME.')]
    require(len(steps)==42,'unexpected callback count')
    captures = {}
    for index,direction in enumerate(('show','hide')):
        start,end = (0,606) if index==0 else (606,0)
        segment = steps[21*index:21*(index+1)]
        require(segment[0]==['IME.start',str(start),str(end)] and
                segment[-1]==['IME.end',str(end)],'wrong lifecycle')
        previous = start
        for tick,(kind,number,fraction,height,clock) in enumerate(segment[1:-1]):
            require(kind=='IME.progress' and int(number)==tick,'missing progress')
            if tick==0:
                epoch=int(clock)
            elapsed=tick*16_666_667
            require(int(clock)==epoch+elapsed,'discontinuous Choreographer time')
            require(abs(float(fraction)-min(1,elapsed/285_000_000))<1e-6,'wrong animation fraction')
            inset=int(height)
            require((inset-previous)*(end-start)>=0 and 0<=inset<=606,'reversed inset')
            if tick in (0,18):
                require(inset==(start if tick==0 else end),'wrong endpoint')
            previous=inset
            event=events[index*19+tick]
            expected='imeStep' if tick else ('tap' if index==0 else 'hardwareBack')
            require(event['command']['op']==expected,'wrong input')
            if expected=='hardwareBack':
                require(event['reply']['handled'] and not event['reply']['defaultInvoked'],'Back escaped')
            tree=event['reply']['tree']
            phase=f"{direction}-{tick}-"+('end' if tick==18 else 'progress')
            require(tree['imeMotion'][1]==phase and int(tree['keyboardInset'][1])==inset,'stale tree')
            require(tree['input.code'][2]==('482' if index else '') and
                    tree['input.code'][4]=='focused','lost input')
            y=tree['button.connect'][3]
            require(y==1424-max(0,inset-48),'Connect did not follow the actual inset')
            if tick in (0,2,5,9,18):
                captures[phase]=pixel(phase)
                require(captures[phase]==y,'render and semantics differ at '+phase)
    return captures


def report(folder):
    rows=[json.loads(line) for line in (folder/'actions.jsonl').read_text().splitlines()]
    callbacks=json.loads((folder/'callbacks.json').read_text())
    captures=validate(rows,callbacks,lambda phase:button_top(folder/(phase+'.png')))
    steps=[r for r in rows if r['command']['op']=='imeStep' and 'error' not in r['reply']]
    costs=sorted(r['wall_ms'] for r in steps)
    return dict(samples=len(costs),median_step_ms=statistics.median(costs),
                nearest_rank_p95_ms=costs[math.ceil(.95*len(costs))-1],
                median_response_bytes=statistics.median(r['bytes'] for r in steps),
                retries=sum('error' in r['reply'] for r in rows),captured_y=captures)


if __name__=='__main__':
    print(json.dumps(report(Path(sys.argv[1])),indent=2))
