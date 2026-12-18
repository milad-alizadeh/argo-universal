"""Guest menu path. Verify actual app navigation and native screen identity independently."""
from progress import verify_progress

HOME='HomeScreen'
PROFILE='ProfileScreen'
LOCALE='LanguageRegionScreen'
MENU='button.menubutton'
ROW='button.profilerow-languageregionscreen'
BACK='button.backbutton'
PATH=[HOME,PROFILE,LOCALE,PROFILE,HOME]

def drive(exchange, observe):
    trees={}
    for name,target,screen,next_target in zip(
            ['Home menu','Language row','Back to Profile','Back to Home'],
            [MENU,ROW,BACK,BACK],PATH[1:],[ROW,BACK,ROW,MENU],strict=True):
        r=exchange(name,dict(op='tap',target=target,until={'all':[
            dict(id='screen',value=screen),dict(id=next_target,enabled=True)]}),screen)
        tree=r['tree']
        if screen==LOCALE: assert ROW not in tree and MENU not in tree
        if screen==PROFILE: assert MENU not in tree
        assert trees.setdefault(screen,tree)==tree
        observe(screen,screen)

def verify(logs):
    assert not any(s.startswith('source NavigationRef.push') for s in logs)
    assert 'source local analytics Navigation: Clicked language_region' in logs
    states=[s.split()[-1] for s in logs if s.startswith('source navigation state ')]
    assert states[:6]==["RootScreen",*PATH], states
    native=[tuple(s.split()[3:]) for s in logs if s.startswith('source stack ')]
    callbacks=[tuple(s.split()[3:]) for s in logs if s.startswith('source native callback ')]
    tags=[tag for tag,event in native if event=='WillAppear']
    assert len(set(tags))==3 and tags==tags[:3]+tags[1::-1],tags
    expected=[(tags[0],kind) for kind in ('WillAppear','Appear','Settled')]
    for i,(before,after) in enumerate(zip(tags,tags[1:])):
        expected.extend([(before,'WillDisappear'),(after,'WillAppear')])
        if i>=2: expected.append((before,'Dismiss'))
        expected.extend([(before,'Disappear'),(after,'Appear'),(after,'Settled')])
    assert native==expected,native
    assert callbacks==[e for e in expected if e[1] not in ('Settled','Dismiss')],callbacks
    verify_progress(logs,*tags[:3])
