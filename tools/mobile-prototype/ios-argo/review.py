"""Check a completed paired iOS trace and print only timing and lifecycle data."""
import json
import statistics
import subprocess
import sys
from pathlib import Path

trial = Path(sys.argv[1])

def rows(name):
    return json.loads((trial / (name+'.json')).read_text())

def value(name):
    [choice] = [item['value'] for item in rows(name)
                if item['label']=='Follow-up suggestions']
    return choice

def compare(first, second):
    # Compare decoded channels with the existing benchmark threshold. Retain
    # exact equality and the largest error even when the threshold passes.
    a,b = [subprocess.check_output(['ffmpeg','-loglevel','error','-i',str(trial/(name+'.png')),
                                    '-pix_fmt','rgb24','-f','rawvideo','-']) for name in (first,second)]
    assert len(a)==len(b)==1206*2622*3
    maximum = 0 if a==b else max(abs(x-y) for x,y in zip(a,b))
    print(first, second, 'RGB exact', a==b, 'max channel error', maximum)
    # The status clock is live. Always report the full image, then separate
    # just the time label if it changed between the two captures.
    if maximum > 12:
        # Clock slot x 38..126 and y 15..50 points at 3x. Include all other chrome.
        for y in range(45,150):
            i = (1206*y + 114)*3
            if y==45:
                aa,bb = bytearray(a),bytearray(b)
            aa[i:i+264*3] = bb[i:i+264*3]
        outside = max(abs(x-y) for x,y in zip(aa,bb))
        print('Max error outside status clock',outside)
        assert outside <= 12


def composer(name):
    return any(i['label']=='Composer' and i['type']=='SwiftUI.AccessibilityNode'
               for i in rows(name))

# An overlay can be identical in both images and survive a pixel diff.
# Check every captured control tree without printing its labels.
def preview_error(item):
    return any(marker in item.get('label', '') for marker in
               ('SB_PREVIEW_API_', 'MissingStoryAfterHmrError'))

contaminated = []
for capture in sorted(trial.glob('*.png')):
    if capture.with_suffix('.json').exists() and any(preview_error(i) for i in rows(capture.stem)):
        contaminated.append(capture.stem)
if contaminated:
    raise SystemExit('FAIL development preview error in ' + ', '.join(contaminated))

stages = [row['stage'] for row in rows('times')]
if 'allow to Sessions' in stages:
    assert 'paired relaunch' not in stages and not (trial/'relaunch.json').exists()
    expected = ['launch','connect','approval reply','allow to Sessions','drawer','settings','Composer','back']
    assert [stage for stage in stages if stage in expected] == expected
    assert any(item['id']=='sessions-scroll' for item in rows('sessions'))
    assert not any(item['label']=='Waiting for approval' for item in rows('sessions'))
    print('Fresh pairing to Sessions and Back without process relaunch')

if (trial/'before-dark.json').exists():
    assert rows('theme-Dark')['choice']=='dark'
    assert rows('theme-System')['choice']=='system'
    for screen in ('before-dark','settings','composer','returned','after-system'):
        style = rows(screen+'-style')
        dark = screen in ('settings','composer','returned')
        assert style['connected'] and not style['scrolling'] and style['scene']==1
        assert style['window']==(2 if dark else 1) and style['override']==(2 if dark else 0)
    for theme in ('Dark','System'):
        touches = [e[2] for e in rows('theme '+theme+'-frames') if e[1]=='touch']
        assert touches[0]==0 and touches[-1]==3
    compare('before-dark','after-system')
    print('System to Dark to System, private storage and window traits verified')

for name in ('settings','returned'):
    assert composer(name)
    assert not any(i['label']=='Close navigation' for i in rows(name))
    assert (trial/(name+'.png')).stat().st_size > 0
print('Settings PNG identical:', (trial/'settings.png').read_bytes()==(trial/'returned.png').read_bytes())
compare('settings','returned')
if (trial/'changed.json').exists():
    assert {value('composer'),value('changed')}=={'0','1'}
    assert value('changed')==value('reopened')
    assert value('composer')==value('restored')
    for first,second in [('composer','restored'),('changed','reopened')]:
        compare(first,second)
    if (trial/'toggle-stored.json').exists():
        for action,screen in [('toggle','changed'),('restore','restored')]:
            assert rows(action+'-stored')['enabled'] == (value(screen)=='1')
        print('AsyncStorage change and restore observed')
    else:
        print('AsyncStorage not measured in this trial')
    print('Switch changed, reopened, restored')

if (trial/'select-stored.json').exists():
    assert rows('select-stored')['title']=='50k tokens'
    assert rows('reset-choice-stored')['title']=='Agent default'
    for stage in ('open select','select','open reset-choice','reset-choice'):
        contacts = [e for e in rows(stage+'-frames') if e[1]=='touch']
        assert contacts[0][2]==0 and contacts[-1][2]==3
        if not stage.startswith('open'):
            assert any('Cell' in part for part in contacts[0][3])
    compare('select','choice-reopened')
    compare('composer','reset-choice')
    print('Picker cell touches and both Server writes observed')
from motion import routes, verify_pairs
transitions = {}
for name in routes(trial):
    events = rows(name+'-frames')
    ticks = [event[0] for event in events if event[1]=='tick']
    lifecycle = [event for event in events if event[1].startswith('view')]
    touches = [event[2] for event in events if event[1]=='touch']
    assert touches[0]==0 and touches[-1]==3, touches
    print(name, lifecycle)
    print('Distinct sampled screen x positions',len({x for event in events if event[1]=='tick' for _,x in event[2]}))
    assert len(ticks)>1
    print(len(ticks),'timer ticks, median interval ms',statistics.median(b-a for a,b in zip(ticks,ticks[1:])))
    changes = {}
    for kind in ('Appear','Disappear'):
        [will] = [event for event in lifecycle if event[1]=='viewWill'+kind+':']
        [did] = [event for event in lifecycle if event[1]=='viewDid'+kind+':']
        assert will[2]==did[2] and will[0]<=did[0], (will,did)
        changes[kind] = did[2]
    transitions[name] = changes
verify_pairs([(r['Appear'],r['Disappear']) for r in transitions.values()])
print('PASS touch down/up and reciprocal RNSScreen lifecycle')
if (trial/'touch-failed.json').exists():
    raise SystemExit('FAIL injected switch. Accessibility results are a separate case.')

if (trial/'appearance-counts.json').exists():
    counts = rows('appearance-counts')
    print('Appearance audit',counts)
    assert counts['unbalanced']==0
    if 'events' in counts:
        from appearance import require
        require(counts, 'allow to Sessions' in stages)
elif (trial/'appearance-audit.json').exists():
    assert not any('Unbalanced calls' in line for line in rows('appearance-audit')), 'Unbalanced UIKit appearance'
else:
    print('UIKit warning count unavailable for this trial')
