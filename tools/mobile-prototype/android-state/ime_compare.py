"""Compare interleaved runs with and without the legacy PNG mirror."""
import json
import math
import statistics
import sys
from pathlib import Path
from ime_review import report, require
from picture import Picture


def stats(samples):
    return dict(n=len(samples),median=round(statistics.median(samples),3),
                p95=round(sorted(samples)[math.ceil(.95*len(samples))-1],3))


def compare(paths):
    require(len(paths)>=2 and len(paths)%2==0,'expected pairs of paths')
    require(len(set(p.resolve() for p in paths))==len(paths),'repeated trial')
    results={}
    reference=None
    for index,path in enumerate(paths):
        mode='native' if index%2 else 'mirror'
        summary=json.loads((path/'summary.json').read_text())
        require(summary['native_only']==(mode=='native') and
                summary['mirror_changed']==(mode=='mirror'),'wrong capture mode')
        review=report(path)
        rows=[json.loads(line) for line in (path/'actions.jsonl').read_text().splitlines()]
        trees=[r['reply']['tree'] for r in rows if r['command']['op'] in
               ('tap','type','hardwareBack','imeStep') and 'error' not in r['reply']]
        if reference is None:
            reference=trees
        require(trees==reference,'changed semantic sequence')
        for name in review['captured_y']:
            require(Picture(paths[0]/(name+'.png'))==Picture(path/(name+'.png')),
                    'changed framebuffer at '+name)
        group=results.setdefault(mode,dict(paths=[],launch=[],step=[],response_bytes=[],
                                            type_ms=[],back_ms=[],retries=0))
        group['paths'].append(path.name)
        retry=0
        for row in rows:
            op=row['command']['op']
            if 'error' in row['reply']:
                require(op=='imeStep' and row['reply']['error']=='stale frame','unexpected rejection')
                group['retries']+=1
                retry+=row['wall_ms']
            elif op=='inspect' and retry:
                retry+=row['wall_ms']
            elif op=='imeStep':
                group['step'].append(row['wall_ms']+retry)
                group['response_bytes'].append(row['bytes'])
                retry=0
            elif op in ('open','type','hardwareBack'):
                key={'open':'launch','type':'type_ms','hardwareBack':'back_ms'}[op]
                group[key].append(round(row['wall_ms'],3))
        require(retry==0,'unfinished retry')
    for group in results.values():
        group['step_ms']=stats(group.pop('step'))
        group['response_bytes']=stats(group['response_bytes'])
    return results


if __name__=='__main__':
    print(json.dumps(compare([Path(x) for x in sys.argv[1:]]),indent=2))
