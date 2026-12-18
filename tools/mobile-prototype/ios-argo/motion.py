"""Check native slide evidence independently of endpoint and screenshot checks."""
import json
from pathlib import Path
import sys

def inspect(events, push):
    def only(name):
        [row] = [event for event in events if event[1] == name]
        return row

    request = only('navigation')
    selector = 'pushViewController:animated:' if push else 'popViewControllerAnimated:'
    if request[2] != selector:
        raise ValueError('wrong navigation operation')
    touches = [e for e in events if e[1]=='touch']
    if [touches[0][2],touches[-1][2]] != [0,3] or touches[0][0] > request[0]:
        raise ValueError('missing injected contact')
    pairs = []
    for kind in ['Appear','Disappear']:
        start, end = only('viewWill'+kind+':'), only('viewDid'+kind+':')
        if start[2] != end[2] or not request[0] <= start[0] <= end[0]:
            raise ValueError('inconsistent controller lifecycle')
        pairs.append((start,end))
    start, end = pairs[0 if push else 1]
    # Only the moving foreground controller counts. Unrelated controllers
    # and pre-tap positions must never be mistaken for animation frames.
    points = [(t,x) for t,kind,positions in (r for r in events if r[1]=='tick')
              if start[0] <= t <= end[0] for identity,x in positions if identity==start[2]]
    distinct = len({round(x) for _,x in points})
    delta = points[-1][1]-points[0][1] if points else 0
    animated = all(e[3] for pair in pairs for e in pair)
    # Evidence of directional motion only. No velocity or parity claim.
    motion = (distinct >= 3 and (delta < -1 if push else delta > 1)
              and all(b[0] > a[0] for a,b in zip(points,points[1:])))
    return dict(requested=request[3], enabled=request[4], animated=animated,
                elapsed_ms=round(end[0]-start[0],3), samples=len(points),
                distinct_x=distinct, dx=delta,
                passed=bool(request[3] and request[4] and animated and motion)), tuple(a[2] for a,b in pairs)

def routes(trial):
    stages = [r['stage'] for r in json.loads((trial/'times.json').read_text())]
    seen = [s for s in stages if s in ('Composer','back after choice','back after toggle','reopen','back')]
    if seen not in (['Composer','back'], ['Composer','back after choice','reopen','back'],
                    ['Composer','back after toggle','reopen','back']):
        raise ValueError('Incomplete or repeated navigation sequence')
    return seen

def verify_pairs(ids):
    if len(ids) not in (2,4):
        raise ValueError('Missing transitions')
    for push,back in zip(ids[::2],ids[1::2]):
        if push != back[::-1] or len(set(push)) != 2 or push[1] != ids[0][1]:
            raise ValueError('Expected reciprocal controllers and the original Settings screen')

def audit(trial):
    result = {}
    ids = []
    for index,name in enumerate(routes(trial)):
        result[name], controllers = inspect(json.loads((trial/(name+'-frames.json')).read_text()),index%2==0)
        ids.append(controllers)
    verify_pairs(ids)
    return result

if __name__ == '__main__':
    report = audit(Path(sys.argv[1]))
    print(json.dumps(report,indent=2))
    sys.exit(0 if all(row['passed'] for row in report.values()) else 1)
