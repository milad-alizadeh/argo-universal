"""Summarise complete same-process native picker rounds only."""
from pathlib import Path
import json
import math
import statistics
import sys

root = Path(sys.argv[1])
times = json.loads((root/'times.json').read_text())
rounds = sorted(root.glob('round-*'))
assert rounds and times[-1]['stage']=='back'
for folder in rounds:
    assert not list(folder.glob('*.png'))
    for action,title in [('select','50k tokens'),('reset-choice','Agent default')]:
        assert json.loads((folder/(action+'-stored.json')).read_text())['title']==title
        events = json.loads((folder/(action+'-frames.json')).read_text())
        touches = [e for e in events if e[1]=='touch']
        assert touches[0][2]==0 and touches[-1][2]==3
        assert any('Cell' in part for part in touches[0][3])
    for action in ('back after choice','reopen'):
        events = json.loads((folder/(action+'-frames.json')).read_text())
        assert any(e[1]=='viewDidAppear:' for e in events)

def stats(values):
    assert len(values)==len(rounds)
    return dict(n=len(values),median=statistics.median(values),
                p95_nearest_rank=sorted(values)[math.ceil(len(values)*.95)-1],samples=values)

report = {}
for stage in ['open select','select menu ready','select','select settled','back after choice',
              'reopen','open reset-choice','reset-choice menu ready','reset-choice','reset-choice settled','picker round']:
    group=[r for r in times if r['stage']==stage]
    if (root/'semantic').exists() and stage.endswith((' menu ready',' settled')):
        assert not group
        continue
    report[stage]={key:stats([r[key] for r in group]) for key in group[0] if key!='stage'}
print(json.dumps(report,indent=2))
