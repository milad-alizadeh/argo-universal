"""Validate an uninterrupted bidirectional Android switch capture, offline."""
import json
import sys
from pathlib import Path

def measure(path):
    rows = json.loads((path/'motion.json').read_text())
    frames = json.loads((path/'frames.json').read_text())
    assert [[r['index'],r['virtual_ns'],r['render_ns']] for r in rows]==frames
    assert [r['index'] for r in rows]==list(range(-6,48))
    start,end = rows[0]['thumb_x'],rows[-1]['thumb_x']
    assert abs(end-start)>32
    assert all(r['thumb_x']==start for r in rows if r['index']<0)
    first = next(r for r in rows if abs(r['thumb_x']-start)>1)
    stable = 1+max(r['index'] for r in rows if r['vs_after']>0)
    assert stable <= 45
    overshoot = max((r['thumb_x']-end)*(1 if end>start else -1) for r in rows)
    return rows,dict(start_px=start,end_px=end,first_motion_tick=first['index'],
                     stable_tick=stable,peak_beyond_endpoint_px=overshoot)

def review(path):
    forward,a = measure(path)
    reverse,b = measure(path/'reverse')
    assert (a['start_px'],a['end_px'])==(b['end_px'],b['start_px'])
    both = forward+reverse
    assert all(y['virtual_ns']-x['virtual_ns']==16666667 for x,y in zip(both,both[1:]))
    return dict(clock='virtual',frames=len(both),forward=a,reverse=b)

if __name__=='__main__':
    print(json.dumps(review(Path(sys.argv[1])),indent=2))
