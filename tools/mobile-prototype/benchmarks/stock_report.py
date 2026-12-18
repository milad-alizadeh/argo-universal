"""Offline analysis of reviewed OS captures only. No device operations."""
import json
from pathlib import Path
from statistics import median
import sys
from stock_ui import confirm

root=Path(sys.argv[1])
def read(path):
    return [json.loads(line) for line in (path/'trials.jsonl').read_text().splitlines()]
first=read(root)
assert len(first)==5 and first[0]['action']=='capture'
opening=first[1:]
replays=read(root/'warm')[:8]
assert len(replays)%4==0
templates=[root/item['after'] for item in opening]
assert all(p.is_file() for p in templates)
all_runs=opening+replays
captures=[first[0]['before_capture_ms']]
print('| Round | Input | Ack ms | Guard and other ms | PNG ms | To verified PNG ms |')
print('| --- | --- | ---: | ---: | ---: | ---: |')
for i,r in enumerate(all_runs):
    j=i%4
    folder=root if i<4 else root/'warm'
    assert r['accepted'] and r['xy']==opening[j]['xy'] and r['action']==opening[j]['action']
    confirm(templates[j-1],folder/r['before'])
    confirm(templates[j],folder/r['after'])
    ack,png,total=(r[k] for k in ('ack_ms','after_capture_ms','to_capture_ms'))
    assert total>ack+png
    captures.extend([r['before_capture_ms'],png])
    label=['Open Settings','General','Back','Home'][j]
    print(f'| {1+i//4} | {label} | {ack:.2f} | {total-ack-png:.2f} | {png:.2f} | {total:.2f} |')
print(f'\nScreenshot inspection took {median(captures):.2f} ms median across {len(captures)} captures. The maximum was {max(captures):.2f} ms.')
for label,group in [('Warm foreground request',replays[::4]),('General',all_runs[1::4]),('Back',all_runs[2::4]),('Home',all_runs[3::4])]:
    if group:
        print(f'\n{label} (n={len(group)}) took {median(r["ack_ms"] for r in group):.2f} ms median to acknowledge and {median(r["to_capture_ms"] for r in group):.2f} ms median to a verified PNG.')
