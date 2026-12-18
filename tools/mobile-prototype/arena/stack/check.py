"""Native stack retention in a single Arena process. No remote services."""
from pathlib import Path
import json
import os
import subprocess

arena = Path(__file__).resolve().parent.parent
launch, push, _, back, logs = (json.loads(line) for line in (arena/'push.jsonl').read_text().splitlines())
rounds = 3
commands = [launch] + [push, back] * rounds + [logs]
gamma = os.environ.get('ARENA_GAMMA') == '1'
run = subprocess.run(['bash', 'run.sh'], cwd=arena, text=True,
                     env=dict(os.environ, ARENA_NORMAL='1', ARENA_MEDIA='0'),
                     input=''.join(json.dumps(c)+'\n' for c in commands),
                     timeout=120, check=True, stdout=subprocess.PIPE)
(arena/'.local'/('gamma-retention.jsonl' if gamma else 'retention.jsonl')).write_text(run.stdout)
responses = [json.loads(row) for row in run.stdout.splitlines()]
assert len(responses) == len(commands)
for reply in responses:
    assert 'error' not in reply, reply
home = responses[0]['tree']
assert home['screen'][1] == 'HomeScreen'
for pushed, returned in zip(responses[1:-1:2], responses[2:-1:2], strict=True):
    assert pushed['tree']['screen'][1] == 'LanguageRegionScreen'
    assert pushed['tree']['button.backbutton'][-1] is not None
    assert not any(key.startswith(('button.homescreen-', 'button.tabbar-')) for key in pushed['tree'])
    assert returned['tree'] == home

trace = responses[-1]['logs']
mounts = [s.split() for s in trace if s.startswith('source native mount ')]
assert len(mounts) == rounds * 2 + 1
classes = (['RNSStackHostComponentView','RNSStackScreenComponentView','RNSStackScreenController']
           if gamma else ['RNSScreenStackView','RNSScreenView','RNSScreen'])
assert all(m[3:6] == classes for m in mounts)
assert [int(m[-1]) for m in mounts] == [1]+[2,1]*rounds
root = mounts[0][6]
pushed_ids = [m[6] for m in mounts[1::2]]
assert len(set(pushed_ids)) == rounds and root not in pushed_ids
assert pushed_ids == [m[6] for m in mounts[2::2]]
assert pushed_ids == [s.split()[3] for s in trace if s.startswith('source stack ') and s.endswith(' Dismiss')]
assert [s.split()[3] for s in trace if s.startswith('source stack ') and s.endswith(' Settled')] == [root]+[n for tag in pushed_ids for n in (tag,root)]
print('Retained Home controller',root,'and dismissed distinct screens',pushed_ids)

if not gamma:
    assert trace.count('source RNSScreenStack finish') == 1 + 2 * rounds
    actions = [s for s in trace if s.startswith(('source navigation push ', 'source navigation pop '))]
    assert actions == ['source navigation push animated 0'] + [
        'source navigation push animated 1', 'source navigation pop animated 1'
    ] * rounds
    expected = [(root, 'WillAppear'), (root, 'Appear'), (root, 'Settled')]
    for child in pushed_ids:
        expected.extend([
            (root, 'WillDisappear'), (child, 'WillAppear'),
            (root, 'Disappear'), (child, 'Appear'), (child, 'Settled'),
            (child, 'WillDisappear'), (root, 'WillAppear'), (child, 'Dismiss'),
            (child, 'Disappear'), (root, 'Appear'), (root, 'Settled')
        ])
    native = [tuple(s.split()[3:]) for s in trace if s.startswith('source stack ')]
    assert native == expected, native
    callbacks = [tuple(s.split()[3:]) for s in trace if s.startswith('source native callback ')]
    assert callbacks == [e for e in expected if e[1] not in ('Settled','Dismiss')], callbacks
    frames = [s.split()[2:] for s in trace if s.startswith('source stackFrame ')]
    from itertools import groupby
    groups = [(direction, list(samples)) for direction,samples in groupby(frames, key=lambda row:row[0])]
    assert [d for d,_ in groups] == ['1','-1']*rounds
    for direction, samples in groups:
        progress = [float(row[-1]) for row in samples]
        assert progress == sorted(progress) and progress[-1] == 1 and any(0 < p < 1 for p in progress)
    print('Verified lifecycle, JS delivery and draw samples', [len(rows) for _,rows in groups])
