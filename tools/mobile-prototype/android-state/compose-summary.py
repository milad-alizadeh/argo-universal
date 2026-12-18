"""Summarize a completed, local Argo / Arena Compose protocol trace."""
import json
import math
import statistics
import sys
from pathlib import Path

directory = Path(sys.argv[1])
rows = [json.loads(line) for line in (directory/'raw.jsonl').read_text().splitlines()]
named = {row['name']: row for row in rows if row['name']}
assert all('error' not in row['reply'] for row in named.values())

def stats(values):
    summary = dict(n=len(values), median=statistics.median(values))
    if len(values) >= 20:
        summary['p95_nearest_rank'] = sorted(values)[math.ceil(.95*len(values))-1]
    return summary

warm = [named[f'warm_{i}'] for i in range(20)]
assert all(row['reply']['tree']['switch.follow-up-suggestions'][2] ==
           row['args']['until']['value'] for row in warm)
summary = {
    'one_shot_ms': {key: named[key]['ms'] for key in
                    ('launch_ms', 'push_ms', 'toggle_ms', 'arena_0', 'back_ms')},
    'warm_toggle': {field: stats([row[field] for row in warm])
                    for field in ('ms', 'ack_ms', 'bytes')},
    'toggle_loop_including_trace_writes_ms': (warm[-1]['end_ns']-warm[0]['start_ns'])/1e6,
    'arena_resume_ms': stats([named[f'arena_{i}']['ms'] for i in range(1,5)]),
    'root_back_to_argo_ms': stats([named[f'return_{i}']['ms'] for i in range(5)]),
    'inspect_ms': stats([r['ms'] for r in rows if r['op']=='inspect' and r['app']=='argo']),
    'full_script_with_captures_ms': (rows[-1]['end_ns']-rows[0]['start_ns'])/1e6,
}
(directory/'summary.json').write_text(json.dumps(summary, indent=2)+'\n')
print(json.dumps(summary))
