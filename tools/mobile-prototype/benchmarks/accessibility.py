"""Read native objects, exercise named activation and validate modal containment."""
import json, os, subprocess, tempfile, sys
from pathlib import Path
from time import perf_counter_ns as now
import menu

os.chdir(Path(__file__).resolve().parent.parent)
out=Path(tempfile.mkdtemp(dir='.local/matched',prefix='access-'))
print(out,flush=True)
device=subprocess.Popen([sys.executable,'device.py'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)


def call(op, error=None, **args):
    data=json.dumps(dict(app='arena',op=op,full=True,**args),separators=(',',':'))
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
    assert r.get('error')==error,row
    return r


def read(name):
    r=call('accessibility')
    items=r['elements']
    (out/(name+'.json')).write_text(json.dumps(items,indent=2))
    by_id={e['id']:e for e in items}
    assert len(by_id)==len(items)
    for e in items:
        assert min(e['bounds'][2:])>0
    return r['frame'],by_id


def navigate(op,ready,screen,**args):
    r=call(op,until={'all':[dict(id='screen',value=screen),dict(id=ready,enabled=True)]},**args)
    assert r['tree']['screen'][1]==screen


try:
    call('open')
    _,home=read('home')
    assert home['menuButton']['role']=='AXButton'
    navigate('tap',menu.ROW,menu.PROFILE,target=menu.MENU)
    frame,profile=read('profile')
    row=profile['profileRow-LanguageRegionScreen']
    assert row['nameSource']=='descendants' and row['label']=='Language & Region'
    call('activate',label='LOG IN',at=frame,error='accessibility press unavailable')
    navigate('activate',menu.BACK,menu.LOCALE,label=row['label'],at=frame)
    current,locale=read('language')
    assert 'menuButton' not in locale and 'profileRow-LanguageRegionScreen' not in locale
    for tag,label,selected in [('en-US','English, United States',True),('en-GB','English, United Kingdom',False)]:
        item=locale['localeOption-'+tag]
        assert item['nameSource']=='explicit' and item['label']==label
        assert item['selected']==selected and item['role']=='AXButton'
        assert item['enabled'] and not item['press']
        call('activate',label=label,at=current,error='accessibility press unavailable')
    call('activate',label=row['label'],at=frame,error='stale frame')
    navigate('activate',menu.ROW,menu.PROFILE,at=current,label=locale['titleButton']['label'])
    assert read('returned')[1]==profile
    navigate('tap',menu.MENU,menu.HOME,target=menu.BACK)
    logs=call('logs')['logs']
    menu.verify(logs)
    presses=[s for s in logs if s.startswith('source accessibilityPerformPress')]
    assert presses==['source accessibilityPerformPress profileRow-LanguageRegionScreen',
                     'source accessibilityPerformPress titleButton'],presses
    (out/'callbacks.json').write_text(json.dumps([s for s in logs if s.startswith(
        ('source transition clock','source accessibilityPerformPress','source navigation state','source stack ','source native callback'))],indent=2))
    call('tap',target='button.homescreen-searchboxbutton',until={'id':'focus','value':'focused'})
    _,modal=read('modal')
    assert set(modal)=={'searchBox-textInput'},modal
    assert modal['searchBox-textInput']['role']=='AXTextField'
    call('tap',target='button.search-history-modal-background-dismiss',until={'id':menu.MENU,'enabled':True})
    assert read('restored')[1]==home
    print('PASS')
finally:
    device.stdin.close()
    assert device.wait(timeout=15)==0
