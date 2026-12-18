"""Compare completed paired runs only. The second mode skips the desktop mirror."""
import json
from pathlib import Path
import statistics
import sys
from picture import Picture


def summarize(path, native):
    assert json.loads((path/'mode.json').read_text())['native_only'] is native
    trace = [json.loads(line) for line in (path/'raw.jsonl').read_text().splitlines()]
    rows = {r['name']: r for r in trace if r['name']}
    stats = json.loads((path/'summary.json').read_text())
    stats['directory'] = str(path)
    for key in ['language', 'profile_back', 'home_back', 'observe', 'observed']:
        series = [rows[f'{key}_{i}'] for i in range(5)]
        stats[key] = {field: statistics.median(r[field] for r in series)
                      for field in ('ms', 'ack_ms', 'bytes') if all(r[field] is not None for r in series)}
    flow = [(rows[f'observed_{i}']['end_ns']-rows[f'observe_{i}']['start_ns'])/1e6 for i in range(5)]
    stats['observe_tap_observe_ms'] = dict(samples=flow, median=statistics.median(flow))
    return stats, {k: r['reply'].get('tree') for k,r in rows.items()}


def compare(mirror, native):
    a, first = summarize(mirror, False)
    b, second = summarize(native, True)
    assert first == second, [k for k in first.keys() | second.keys() if first.get(k)!=second.get(k)]
    for file in ['arena-events.json','lifecycle.json']:
        assert (mirror/file).read_bytes()==(native/file).read_bytes(),file
    screens = sorted(f.name for f in mirror.glob('*.png'))
    assert {'profile.png','language.png','toggled.png','dialog.png','returned.png'} <= set(screens)
    assert screens == sorted(f.name for f in native.glob('*.png'))
    for file in screens:
        assert Picture(mirror/file)==Picture(native/file),file
    report = dict(mirror=a, on_demand=b, images=screens, max_channel_tolerance=2)
    (native/'comparison.json').write_text(json.dumps(report,indent=2)+'\n')
    print(native/'comparison.json')


if __name__=='__main__':
    compare(*map(Path,sys.argv[1:]))
