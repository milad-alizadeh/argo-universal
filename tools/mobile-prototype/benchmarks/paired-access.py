"""Named presses on mounted Expo hosts in the retained isolated Settings workload."""
import json, os, shutil, subprocess, sys, tempfile
from pathlib import Path
from time import perf_counter_ns as now

os.chdir(Path(__file__).resolve().parent.parent)
out=Path(tempfile.mkdtemp(dir='.local/matched',prefix='argo-access-'))
print(out,flush=True)
device=subprocess.Popen([sys.executable,'device.py'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)


def call(op, error=None, **args):
    data=json.dumps(dict(app='argo',op=op,full=True,**args),separators=(',',':'))
    start=now()
    print(data,file=device.stdin,flush=True)
    line=device.stdout.readline()
    r=json.loads(line)
    end=now()
    accepted=r.get('accepted_ns')
    row=dict(request=json.loads(data),frame=r.get('frame'),wall_ms=(end-start)/1e6,
             ack_ms=(accepted[0]-start)/1e6 if accepted else None,
             received=len(line.encode()),error=r.get('error'))
    with (out/'raw.jsonl').open('a') as stream:
        print(json.dumps(row),file=stream)
    if r.get('error')!=error and op!='logs':
        log=call('logs')
        print(log['errors'][-6:],log['logs'][-3:],flush=True)
    assert r.get('error')==error,row
    return r


def read(name):
    r=call('accessibility')
    items=r['elements']
    (out/(name+'.json')).write_text(json.dumps(items,indent=2))
    assert all(e['nameSource']=='host' and min(e['bounds'][2:])>0 for e in items)
    by_label={e['label']:e for e in items}
    assert len(by_label)==len(items)
    return r['frame'],by_label


def shot(name):
    shutil.copy(call('screenshot')['file'],out/(name+'.png'))


toggle='switch.follow-up-suggestions'
label='Follow-up suggestions'
composer='button.composer'


def open_composer():
    call('open')
    frame,items=read('settings')
    assert [e['label'] for e in items.values() if e['press']]==['Composer']
    assert items['Composer']['role']=='AXButton'
    call('activate',label='Projects',at=frame,error='accessibility press unavailable')
    r=call('activate',label='Composer',at=frame,until={'id':toggle,'enabled':True})
    assert r['tree']['screen'][1]=='Composer'
    call('activate',label='Composer',at=frame,error='stale frame')
    return r['tree'][toggle][2]


def verify_value(name,value):
    frame,items=read(name)
    if 'Back' not in items:
        shot('missing')
        print([s for s in call('logs')['logs'] if s.startswith('source header')])
    assert set(items)=={label,'Auto-compact','Back'}
    assert items['Back']['role']=='AXButton' and items['Back']['press']
    assert items['Back']['bounds'][2:]==[44,44]
    assert items[label]['role']=='AXCheckBox' and items[label]['press']
    assert items[label]['value']==('1' if value=='true' else '0')
    assert items['Auto-compact']['role']=='AXPopUpButton'
    assert items['Auto-compact']['value']==call('inspect')['tree']['picker.auto-compact'][2]
    return frame


try:
    initial=open_composer()
    assert initial in ('true','false')
    frame=verify_value('before',initial)
    shot('before')
    changed='true' if initial=='false' else 'false'
    try:
        call('activate',label=label,at=frame,until={'id':toggle,'value':changed})
        verify_value('changed',changed)
        shot('changed')
    finally:
        if call('inspect')['tree'][toggle][2]!=initial:
            call('activate',label=label,at=call('accessibility')['frame'],until={'id':toggle,'value':initial})
    current=verify_value('restored',initial)
    call('activate',label='Back',at=current,until={'id':composer,'enabled':True})
    logs=call('logs')
    assert logs['errors']==['accessibility press unavailable','stale frame'],logs['errors'][:2]
    trace=[s for s in logs['logs'] if s.startswith(('source header Back','source transition clock','source SwiftUI accessibility','source Expo Button',
        'source ToggleView','source persisted follow','source StackRouter','source encrypted system.info'))]
    (out/'events.json').write_text(json.dumps(trace,indent=2))
    for part,count in [('header Back target',1),('SwiftUI accessibilityPerformPress',3),('Expo Button.onButtonPress',1),
                       ('ToggleView.onIsOnChange',2),('persisted follow-up-suggestions',2),('StackRouter GO_BACK',1),('StackRouter NAVIGATE',1)]:
        assert sum(part in s for s in trace)==count,trace
    call('close')
    assert open_composer()==initial
    verify_value('reopened',initial)
    call('tap',target='back',until={'id':composer,'enabled':True})
    print('PASS')
finally:
    device.stdin.close()
    assert device.wait(timeout=15)==0
