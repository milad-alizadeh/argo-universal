"""Native UTF-16 range edits across a guest Arena → paired Argo round trip."""
import json, os, shutil, subprocess, sys, tempfile
from pathlib import Path
from time import perf_counter_ns as now

os.chdir(Path(__file__).resolve().parent.parent)
out = Path(tempfile.mkdtemp(dir='.local/matched', prefix='edit-'))
print(out, flush=True)
p = subprocess.Popen([sys.executable,'device.py'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)


def call(op, app='arena', error=None, **args):
    request = dict(op=op,app=app,full=True,**args)
    wire = json.dumps(request, separators=(',',':'))
    t = now()
    print(wire,file=p.stdin,flush=True)
    line = p.stdout.readline()
    r = json.loads(line)
    end = now()
    ack = r.get('accepted_ns')
    sample = dict(request=request,wall_ms=(end-t)/1e6,ack_ms=(ack[0]-t)/1e6 if ack else None,
                  bytes=len(line.encode()),frame=r.get('frame'),error=r.get('error'),
                  selection=r.get('selection'),query=r.get('tree',{}).get('search'))
    with (out/'raw.jsonl').open('a') as f:
        print(json.dumps(sample),file=f)
    if r.get('error')!=error and op!='logs':
        print([s for s in call('logs')['logs'] if s.startswith(('source RN field','source editor'))][-10:])
    assert r.get('error')==error, sample
    return r


def shot(name):
    shutil.copy(call('screenshot')['file'],out/(name+'.png'))


def edit(start,length,text,expected,caret):
    r = call('edit',target='search',start=start,length=length,text=text)
    assert r['tree']['search'][2]==expected and r['selection']==[caret,0], r
    return r


def check_caret(caret):
    r=call('selection',target='search')
    assert r['selection']==[caret,0] and r['tree']['focus'][1]=='focused',r
    return r['tree']


def denied(start,length,error,**args):
    call('edit',target='search',start=start,length=length,text='!',error=error,**args)


try:
    assert 'button.composer' in call('open','argo')['tree']
    home = 'button.homescreen-searchboxbutton'
    call('open')
    opened=call('tap',target=home,until={'id':'focus','value':'focused'})
    check_caret(0)
    edit(0,0,'Rookie 🏀','Rookie 🏀',9)
    denied(8,0,'split surrogate pair')
    denied(11,0,'range outside text')
    denied(0,0,'stale frame',at=opened['frame'])
    edit(1,2,'é','Rékie 🏀',2)
    original=check_caret(2)
    shot('before')
    assert 'button.composer' in call('open','argo')['tree']
    denied(0,0,'app is backgrounded')
    assert call('open')['tree']==original
    assert check_caret(2)==original
    shot('returned')
    edit(1,1,'oo','Rookie 🏀',3)
    edit(6,3,'','Rookie',6)
    edit(6,0,' 👩‍💻','Rookie 👩‍💻',12)
    denied(9,0,'split composed character')
    check_caret(12)
    edit(6,6,'','Rookie',6)
    shot('edited')
    call('tap',target='button.searchbox-crossbutton',until={'id':'search','value':''})
    check_caret(0)
    call('tap',target='button.search-history-modal-background-dismiss',until={'id':home,'enabled':True})
    events=[s for s in call('logs')['logs'] if s.startswith('source RN field ')]
    (out/'events.json').write_text(json.dumps(events,indent=2))
    assert events.count('source RN field begin')==events.count('source RN field end')==1
    assert events.count('source RN field change')==6
    ranges=[s.split()[-2:] for s in events if 'shouldChange' in s]
    assert ranges==[s.split() for s in ['0 0','1 2','1 1','6 3','6 0','6 6']],ranges
    expected=['source RN field begin']
    for (start,size),caret in zip(ranges,[9,2,3,6,12,6],strict=True):
        expected.extend([f'source RN field shouldChange {start} {size}',
                         'source RN field change',f'source RN field selection {caret} 0'])
    assert events==expected+['source RN field end'],events
    print('PASS')
finally:
    p.stdin.close()
    assert p.wait(timeout=15)==0
