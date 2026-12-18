"""Exercise the foreground Android dialog, IME and activity across two apps."""
import json,os,shutil

def exercise(call,out,settings,shown):
    def arena(op,**kw): return call(op,'arena',**kw)
    def capture(name):
        shutil.copy(arena('screenshot',source='androidWindow')['file'],out/(name+'.png'))
    home='button.homescreen-searchboxbutton'
    tags=[]
    keys=os.getenv('PROBE_KEYS')=='1'
    try:
        for i in range(5):
            if i: arena('tap',target=home,until=shown)
            assert arena('keyboard')['reportedVisible']
            tree=arena('inspect')['tree']
            tags.append(tree['modal'][1])
            assert tree['search'][2]=='',tree
            value='rookie'+str(i)
            if keys:
                if not i:
                    arena('windowFocus',focused=False)
                    arena('keyPress',target='search',text='x',error='window has no focus')
                    arena('windowFocus',focused=True)
                    for invalid in ('Q','96','🏀'):
                        arena('keyPress',target='search',text=invalid,error='unsupported Android key')
                    arena('keyPress',target='search',text='x',at=0,error='stale frame')
                    arena('keyPress',target='search',text='Backspace',error='no preceding text')
                for n,key in enumerate(value,1):
                    before=arena('inspect')
                    assert before['tree']['search'][2]==value[:n-1]
                    result=arena('keyPress',target='search',at=before['frame'],text=key,until={'id':'search','value':value[:n]})
                    assert result['selection']==[n,0] and result['tree']['search'][2]==value[:n]
                def send(key,expected,offset):
                    result=arena('keyPress',target='search',text=key,until={'id':'search','value':expected})
                    assert result['selection']==[offset,0] and result['tree']['search'][2]==expected,result
                    node,=arena('accessibility',target='search')['elements']
                    assert node['selection']==[offset,offset] and node['text']==expected,node
                send('ArrowLeft',value,6)
                send('ArrowRight',value,7)
                arena('selectRange',target='search',start=6,length=1,via='accessibility')
                send('z','rookiez',7)
                send('Backspace','rookie',6)
                arena('setComposingText',target='search',text='x')
                arena('keyPress',target='search',text='z',error='active composition')
                arena('commitText',target='search',text='🏀')
                send('Backspace','rookie',6)
                send(str(i),value,7)
            else:
                arena('type',target='search',text=value,until={'id':'search','value':value})
            if not i: capture('typed')
            assert call('open','argo')['tree']==settings
            arena('accessibility',target='search',error='app is backgrounded')
            if keys: arena('keyPress',target='search',text='x',error='app is backgrounded')
            arena('open',until=shown)
            node,=arena('accessibility',target='search')['elements']
            assert node['visible'] and node['focused'] and node['text']==value,node
            first=arena('hardwareBack',at=arena('inspect')['frame'],until={'id':'keyboardInset','value':'0'})
            assert first['consumer']=='ime' and first['tree']['search'][2]==value
            second=arena('hardwareBack',at=arena('keyboard')['frame'],until={'id':home})
            assert second['consumer']=='dialog' and second['handled'] and not second['listener']
            assert not second['conditionMet'] and second['tree']==first['tree']
            if not i: capture('after-back')
            arena('tap',target='button.search-history-modal-background-dismiss',until={'id':home,'enabled':True})
            arena('accessibility',target='search',error='Android field unavailable')
            if not i: capture('activity')
    finally:
        rows=[s for s in arena('logs')['logs'] if s.startswith(('source SearchDialog','source Activity.lifecycle ','source Activity.onWindowFocusChanged','source PhoneWindow','source Modal.js','source Fabric event topRequestClose','source Android window observer'))]
        (out/'dialog.json').write_text(json.dumps(rows,indent=2))
    assert [r.split()[-1] for r in rows if r.startswith('source Activity.lifecycle ')]==['resume']+['pause','resume']*5
    assert len(set(tags))==5,tags
    assert all('down=true up=true' in r for r in rows if r.startswith('source SearchDialog Back'))
    if keys:
        events=[r.split()[-2:] for r in rows if r.startswith('source SearchDialog key ')]
        assert events==[['action=0','handled=true'],['action=1','handled=false']]*65,events
    assert [r.split()[-1] for r in rows if r.startswith('source SearchDialog Back')]==['tag='+tag for tag in tags]
    assert rows.count('source SearchDialog detached')==5
    assert [r.split()[-1] for r in rows if r.startswith('source Fabric event topRequestClose ')]==tags
    assert [r.split()[-1] for r in rows if r.startswith('source Activity.onWindowFocusChanged ')]==['true']+['false','true']*5
    assert [r.split()[-1] for r in rows if r.startswith('source Android window observer ')]==(['false','true'] if keys else [])+['false','true','false']*5
    assert (out/'typed.png').read_bytes()==(out/'after-back.png').read_bytes()!=(out/'activity.png').read_bytes()
    if keys: measure_keys(out)


def measure_keys(out):
    import math,statistics
    rows=list(map(json.loads,(out/'raw.jsonl').read_text().splitlines()))
    pairs=[(a,b) for a,b in zip(rows,rows[1:]) if a['request']['op']=='inspect'
           and b['request']['op']=='keyPress' and 'error' not in b['reply']]
    assert len(pairs)==35
    stats={}
    def sample(name,values):
        values=list(values)
        stats[name]=dict(n=len(values),median=statistics.median(values),raw=values)
        if len(values)>=20:
            stats[name]['p95']=sorted(values)[math.ceil(.95*len(values))-1]
    def span(a,b): return (b['start_ns']-a['start_ns'])/1e6+b['ms']
    sample('inspect_ms',(a['ms'] for a,b in pairs))
    sample('key_ms',(b['ms'] for a,b in pairs))
    sample('inspect_through_key_ms',(span(a,b) for a,b in pairs))
    sample('reply_bytes',(b['bytes'] for a,b in pairs))
    sample('seven_keys_ms',(span(pairs[i][0],pairs[i+6][1]) for i in range(0,35,7)))
    sample('dialog_back_ms',(v['ms'] for v in rows if v['reply'].get('consumer')=='dialog'))
    for app in ('argo','arena'):
        opens=[v['ms'] for v in rows if v['request']['op']=='open' and v['request']['app']==app]
        assert len(opens)==6
        stats[app+'_initial_ms']=opens[0]
        sample(app+'_resume_ms',opens[1:])
    (out/'latency.json').write_text(json.dumps(stats,indent=2))
