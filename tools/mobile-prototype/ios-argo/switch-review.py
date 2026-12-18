"""Read-only evidence for switch delivery. No success inferred from a gesture alone."""
import collections
import json
from pathlib import Path
import sys

for argument in sys.argv[1:]:
    path = Path(argument)
    rows = json.loads(path.read_text())
    touches = [r for r in rows if r[1]=='touch']
    samples = [r for r in rows if r[1]=='switch']
    actions = [r for r in rows if r[1] in ('handler','completion','switchAction','setOn')]
    animations = [r for r in rows if r[1]=='animations']
    keys = collections.Counter(a[0] for row in animations for a in row[2])
    print(json.dumps(dict(trial=path.parent.name, file=path.name,
        touchPhases=[r[2] for r in touches],
        hitSwitch=any('UISwitch' in r[3] for r in touches),
        actions=actions, animationSamples=dict(keys), samples=len(samples),
        states=sorted(set(tuple(r[2:]) for r in samples)),
        firstMs=touches[0][0] if touches else None,
        lastMs=touches[-1][0] if touches else None)))
