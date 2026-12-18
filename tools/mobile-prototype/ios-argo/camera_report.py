"""Check the Argo denial loop and independently reject obscured form controls."""
import json
from pathlib import Path
import re
import sys


def check(condition, description):
    if not condition:
        raise ValueError(description)


def geometry(views, editor, controls):
    def frame(name):
        pattern = re.escape(name) + r' \{\{([^,]+), ([^}]+)\}, \{([^,]+), ([^}]+)\}\}'
        match, = re.findall(pattern, views)
        return tuple(map(float, match))

    _, y, _, height = frame('RNSNavigationBar')
    _, keyboard, _, _ = frame('KeyboardTrackingView')
    scan, = [c['box'] for c in controls if c['label']=='Scan instead']
    return dict(header_bottom=y+height, input_top=editor['bounds'][1],
                scan_bottom=scan[1]+scan[3], keyboard_top=keyboard,
                input_clearance=editor['bounds'][1]-y-height,
                scan_clearance=keyboard-scan[1]-scan[3])


def review(folder):
    def read(name):
        return json.loads((folder/(name+'.json')).read_text())

    digit, = [key for key in ('2','7') if (folder/(key+'_key.png')).exists()]
    for stage in ('Continue','manual',digit+'_key','Delete_key','scan again'):
        events = [r for r in read(stage+'-frames') if r[1]=='touch']
        check(events and events[0][2]==0 and events[-1][2]==3, stage+' down/up')
        if stage.endswith('_key'):
            check('UIKeyboardLayoutStar' in events[0][3], stage+' keyboard hit')
    for stage,length in [('manual',0),(digit+'_key',1),('Delete_key',0)]:
        editor = read(stage+'-editor')
        check(editor['matches'] and editor['length']==length and editor['focused']
              and editor['keyboard']==4 and editor['type']=='RCTUITextField', stage+' editor')
        check(any(c['label']==digit for c in read(stage))==bool(length),stage+' React digit')
    for stage in ('denied','refused-again'):
        controls = read(stage)
        check({'Camera access is off','Open Settings','Enter code instead'} <=
              {c['label'] for c in controls}, stage+' refusal')
        check(not any(c['type']=='TUIKBKeyView' and 0<=c['box'][1]<874 for c in controls),
              stage+' keyboard remains visible')
    for stage in ('initial','denied','manual',digit+'_key','Delete_key','refused-again'):
        check((folder/(stage+'.png')).stat().st_size,stage+' image')
        check(not any('SB_PREVIEW_API_' in c['label'] for c in read(stage)), stage+' preview error')
    start, pending, end = (read('camera-'+name) for name in ('initial','pending','final'))
    check(start['reads'] and not start['denied'] and start['requests']==0,'initial status')
    check(pending['pending']==1 and pending['completions']==0,'pending request')
    check(end['denied'] and end['requests']==end['completions']==1 and end['deniedReads']>=2
          and end['pending']==end['blockedStarts']==0,'repeat refusal')
    print('PASS denial, native numeric entry, deletion and return without another request')
    metrics = geometry((folder/'manual-views.txt').read_text(),read('manual-editor'),read('manual'))
    print(json.dumps(metrics,indent=2))
    check(min(metrics['input_clearance'],metrics['scan_clearance'])>=0,'form overlaps system chrome')


if __name__=='__main__':
    try:
        review(Path(sys.argv[1]))
    except ValueError as error:
        sys.exit('FAIL '+str(error))
