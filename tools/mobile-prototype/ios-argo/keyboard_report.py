"""Review Sessions search touches separately from direct UIKeyInput insertion."""
import json
import math
from pathlib import Path
import statistics
import sys

KEYS = {'letter a':('a_key','a'), 'letter r':('r_key','ar'),
        'delete r':('delete_key','a'), 'delete a':('delete_key','')}

def read(folder, name):
    return json.loads((folder/(name+'.json')).read_text())

def review(folder):
    def touch(name, target):
        path = [e for e in read(folder,name+'-frames') if e[1]=='touch']
        assert path[0][2]==0 and path[-1][2]==3 and target in path[0][3], name

    def editor(name,length,focused=True):
        field = read(folder,name+'-editor')
        assert field['type']=='UISearchBarTextField' and field['length']==length
        assert field['matches'] and field['focused']==focused

    touch('focus search','UISearchBarTextField')
    editor('keyboard',0)
    for name,(key,value) in KEYS.items():
        touch(name,'UIKeyboardLayoutStar')
        observed = read(folder,name+'-input')
        assert observed['key']==key and observed['applied']==value
        editor(name,len(value))
    touch('blur search','_UIButtonBarButton')
    editor('blurred',0,False)
    if (folder/'sessions.png').exists():
        for name in ('sessions','keyboard','searched','cleared','blurred'):
            assert (folder/(name+'.png')).stat().st_size
            controls = read(folder,name)
            assert not any('SB_PREVIEW_API_' in item['label'] for item in controls)
            visible = {i['id'] for i in controls if i['type']=='TUIKBKeyView' and 0<=i['box'][1]<874}
            if name in ('keyboard','searched','cleared'):
                assert {'a_key','r_key','delete_key'} <= visible
            else:
                assert not visible
            labels = {i['label'] for i in controls}
            if name == 'searched':
                assert 'No matching Sessions' in labels and any('matches "ar"' in s for s in labels)
            else:
                assert 'No Projects yet' in labels
    rows = read(folder,'times')
    start = next(i for i,e in enumerate(rows) if e['stage']=='focus search')
    labels = ['focus search',*(k for n in KEYS for k in (n,n+' applied')),'blur search','keyboard round']
    assert [e['stage'] for e in rows[start:]] == labels
    return {e['stage']:e for e in rows[start:]}

def summary(samples):
    return dict(raw=samples,median=round(statistics.median(samples),3),
                p95=sorted(samples)[math.ceil(.95*len(samples))-1])

def report(root):
    rounds = sorted(root.glob('round-*')) or [root]
    data = [review(d) for d in rounds]
    stages = {}
    for name in ['focus search',*KEYS,'blur search','keyboard round']:
        stages[name] = {metric:summary([r[name][metric] for r in data])
                        for metric in ('ack_ms','observed_ms') if metric in data[0][name]}
        if name in KEYS:
            stages[name]['applied_ms'] = summary([r[name+' applied']['observed_ms'] for r in data])
    return dict(rounds=len(data),capture=(rounds[0]/'sessions.png').exists(),stages=stages)

if __name__ == '__main__':
    print(json.dumps(report(Path(sys.argv[1])),indent=2))
