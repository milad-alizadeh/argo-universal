"""Drive one persistent Android connection using the app's mounted editor."""
import json,os,shutil

def exercise(call,out,settings,shown):
    def arena(op,**kw): return call(op,'arena',**kw)
    window=os.getenv('PROBE_ANDROID_NAVIGATION')=='1'
    def shot(name):
        shutil.copy(arena('screenshot')['file'],out/(name+'.png'))
        if window:
            shutil.copy(arena('screenshot',source='androidWindow')['file'],out/(name+'-window.png'))
    def ime(op,**kw): return arena(op,target='search',**kw)
    def check(result,value,span,caret):
        assert result['tree']['search'][2]==value,result
        assert result['composing']==span and result['selection']==[caret,0],result
    def edit(op,text,value,span,caret):
        result=ime(op,text=text,until={'id':'search','value':value})
        check(result,value,span,caret)
    compose='setComposingText'
    commit='commitText'
    finish='finishComposingText'
    try:
        check(ime('imeState'),'',None,0)
        ime(compose,text='x',at=0,error='stale frame')
        ime(compose,text='x'*121,error='oversized query')
        ime(finish,error='no active composition')
        for i in range(5):
            edit(compose,'ro','ro',[0,2],2)
            edit(compose,'rook','rook',[0,4],4)
            if i==0: shot('marked')
            check(ime(finish),'rook',None,4)
            if i==0:
                shot('finished')
                assert (out/'marked.png').read_bytes()!=(out/'finished.png').read_bytes()
            edit(compose,'ie','rookie',[4,2],6)
            edit(commit,'ie 🏀','rookie 🏀',None,9)
            arena('selectRange',target='search',start=7,length=2)
            edit(compose,'か','rookie か',[7,1],8)
            edit(compose,'かな','rookie かな',[7,2],9)
            edit(commit,'仮名','rookie 仮名',None,9)
            if i==0: shot('converted')
            arena('edit',target='search',start=0,length=9,text='')
        edit(compose,'resume','resume',[0,6],6)
        assert call('open','argo')['tree']==settings
        ime('imeState',error='app is backgrounded')
        arena('open',until=shown)
        check(ime('imeState'),'resume',None,6)
        edit(compose,'d','resumed',[6,1],7)
        shot('before-blur')
        arena('windowFocus',focused=False)
        ime(commit,text='blocked',error='window has no focus')
        arena('windowFocus',focused=True)
        check(ime('imeState'),'resumed',None,7)
        shot('returned')
        assert (out/'before-blur.png').read_bytes()!=(out/'returned.png').read_bytes()
        arena('selectRange',target='search',start=6,length=1)
        edit(compose,'d','resumed',[6,1],7)
        edit(commit,'d','resumed',None,7)
        shot('same-text')
        assert (out/'same-text.png').read_bytes()==(out/'returned.png').read_bytes()
        if window:
            def pixels(name): return (out/(name+'-window.png')).read_bytes()
            assert pixels('marked')!=pixels('finished')
            assert pixels('before-blur')!=pixels('returned')==pixels('same-text')
        edit(commit,'!','resumed!',None,8)
    finally:
        rows=[s for s in arena('logs')['logs'] if s.startswith(('source SearchDialog','source PhoneWindow','source visibility retry ','source InputConnection','source TextInput.js','source Editable delta','source AppState.js','source Android window','source Android editor'))]
        (out/'composition.json').write_text(json.dumps(rows,indent=2))

    changes=[int(s.split()[-1]) for s in rows if s.startswith('source TextInput.js change ')]
    assert changes==list(range(2,87,2)),changes
    ops=[s.split()[2] for s in rows if s.startswith('source InputConnection ') and ' imeState ' not in s]
    assert [s for s in rows if s.startswith('source TextInput.js selection ')][-3:]==['source TextInput.js selection 6 7','source TextInput.js selection 7 7','source TextInput.js selection 8 8']
    assert ops==[compose,compose,finish,compose,commit,compose,compose,commit]*5+[compose,compose,compose,commit,commit]
