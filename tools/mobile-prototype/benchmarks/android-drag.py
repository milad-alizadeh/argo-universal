"""Native Android hit testing and RN retention on Arena's clear button."""
import base64,json,math,subprocess
from modal_driver import call,capture,device,out,mounted_frames

clear='button.searchbox-crossbutton'
outside=[[-4,0],[-20,1],[-55,1]]
inside=[[-3,1],[2,-1]]
reenter=outside+[[-10,0],[0,0]]
def trace():
    logs=[s for s in call('logs') if s.startswith(('source TouchEventEmitter','source Pressability ',
          'source Android MotionEvent','source Android ImageButton','source Android responder presses',
          'source mountedOpacity','source android.widget.EditText animateIcon','source android.widget.EditText stepIcon','source android.widget.EditText removeIcon','source TouchableOpacity','source Fabric responder','source native measure'))]
    (out/'trace.json').write_text(json.dumps(logs,indent=2))
    return logs

def render(values):
    icon=(out/'icon.txt').read_text()
    assert icon.startswith('icon ') and len(icon.splitlines())==1
    commands=['mount : : 100 40 14 :c2Fucy1zZXJpZg== #000000 #000000 0 0',icon]
    commands.extend(f'opacity {v}' for v in values)
    result=subprocess.run(['bash','android-layout/run.sh'],input='\n'.join(commands)+'\n',
                          text=True,capture_output=True,check=True)
    frames=result.stdout.splitlines()[2:]
    assert len(frames)==len(values)
    for i,line in enumerate(frames):
        png=base64.b64decode(line.split()[4][1:])
        (out/f'alpha-{i:02}.png').write_bytes(png)
    sums=[int(line.split()[5]) for line in frames]
    assert sums[0]==sums[-1]>0 and sums[9]==sums[10]
    assert all(abs(s/sums[0]-v)<0.015 for s,v in zip(sums,values)),sums
    (out/'pixels.json').write_text(json.dumps(dict(alpha=values,sums=sums)))

def replay(rows):
    configs=[json.loads(r.split(' ',3)[3]) for r in rows if r.startswith('source TouchableOpacity timing ')]
    assert [c['duration'] for c in configs]==[0,250,0,250,0,250,150,250]*5
    lines=[]
    for c in configs:
        assert c['native'] and c['iterations']==1 and c['type']=='frames'
        assert c['toValue']==(1 if c['duration']==250 else 0.2)
        assert len(c['frames'])==round(c['duration']*60/1000)+1
        start=c['initial'] if c['duration']!=250 else 0.2
        lines.append(' '.join(map(str,[start,c['toValue'],*c['frames']])))
    java='/Applications/Android Studio.app/Contents/jbr/Contents/Home/bin/java'
    result=subprocess.run([java,'-jar','.local/android-layout/replay.jar'],input='\n'.join(lines)+'\n',
                          text=True,capture_output=True,check=True)
    samples=[list(map(float,line.split())) for line in result.stdout.splitlines()]
    assert len(samples)==len(configs)
    for c,values in zip(configs,samples):
        assert len(values)==len(c['frames']) and values[-1]==c['toValue']
        for i,v in enumerate(values):
            t=i/(len(values)-1) if len(values)>1 else 1
            eased=2*t*t if t<0.5 else 1-2*(1-t)**2
            expected=0.2+0.8*eased if c['duration']==250 else 1-0.8*eased
            assert math.isclose(v,expected)
    (out/'virtual-opacity.json').write_text(json.dumps(samples))
    render(samples[6]+samples[7])

try:
    call('open')
    call('tap',target='button.homescreen-searchboxbutton',until={'id':'keyboardInset','value':'304'})
    call('keyboard')
    for i in range(5):
        call('type',target='search',text='rookie',until={'id':clear,'enabled':True})
        before=call('inspect')
        frame=before['frame']
        if i==0:
            capture('before')
            call('moveTouch','stale frame',target=clear,at=0,offsets=outside)
            call('moveTouch','invalid touch offsets',target=clear,at=frame,offsets=[[1,2]]*33)
            call('moveTouch','Android button unavailable',target=clear,at=frame,offsets=[[90,0]])
        result=call('moveTouch',target=clear,at=frame,offsets=outside)
        assert not result['pressed'] and result['tree']==before['tree']
        if i==0:
            capture('fading')
            first=mounted_frames(settled=True)
            assert first[0][0]=='start' and first[1][-1]=='1'
            assert any(0.2<float(row[2])<1 for row in first)
            assert all(abs(int(row[3])/int(first[-1][3])-float(row[2]))<0.015 for row in first)
            capture('outside')
            assert (out/'before.png').read_bytes()==(out/'outside.png').read_bytes()
        if i==1:
            current=mounted_frames(after=previous+1)
            assert float(current[-1][2])<1
        result=call('moveTouch',target=clear,at=frame,offsets=inside,until={'id':'search','value':''})
        assert result['pressed'] and clear not in result['tree']
        if i==0: capture('inside')
        call('type',target='search',text='rookie',until={'id':clear,'enabled':True})
        frame=call('inspect')['frame']
        result=call('moveTouch',target=clear,at=frame,offsets=reenter,until={'id':'search','value':''})
        assert result['pressed'] and clear not in result['tree']
        if i==0:
            capture('reentered')
            previous=sum(row.startswith('source mountedOpacity ') for row in call('logs'))
        if i==1:
            samples=[row.split()[2:] for row in call('logs') if row.startswith('source mountedOpacity ')]
            interrupted=next(j for j in range(previous,len(samples)) if samples[j][0]=='interrupt')
            assert 0.3<float(samples[interrupted-1][2])<1
            assert float(samples[interrupted][2])==0.2
    rows=trace()
    clicks=[int(s.split('clicks=')[1]) for s in rows if s.startswith('source Android ImageButton')]
    presses=[int(s.split()[-1]) for s in rows if s.startswith('source Android responder presses')]
    assert clicks==[0,1,0]*5,clicks
    assert presses==[0,1,1]*5,presses
    batches=[json.loads(s.split(' ',2)[2]) for s in rows if s.startswith('source TouchEventEmitter')]
    times=[list(map(int,s.split()[4:])) for s in rows if s.startswith('source Android MotionEvent')]
    assert len(batches)==len(times)==15
    for events,stamps,path in zip(batches,times,[outside,inside,reenter]*5):
        assert [name for name,_ in events]==['touchStart']+['touchMove']*len(path)+['touchEnd']
        assert len(events)==len(stamps) and sorted(stamps)==stamps
        start=events[0][1]
        for (_,event),ns,(x,y) in zip(events,stamps,[[0,0]]+path+[path[-1]]):
            assert event['target']==start['target']
            assert (event['pageX'],event['pageY'])==(start['pageX']+x,start['pageY']+y)
            assert abs(event['timestamp']-ns/1e6)<0.00001
    regions=[s.split()[2] for s in rows if 'PRESS_RECT' in s]
    enter,leave='ENTER_PRESS_RECT','LEAVE_PRESS_RECT'
    assert regions==([enter,enter,leave]+[enter,enter]+[enter,enter,leave,enter,enter])*5
    running=False
    removals=0
    for row in call('logs'):
        if row.startswith('source mountedOpacity '):
            if row.split()[2] in ('timer','display'): assert running
            running=row.endswith(' 1')
        if row.startswith('source android.widget.EditText removeIcon '):
            removals+=1
            running=False
    assert removals==10 and not running
    def pixels(name):
        return subprocess.check_output(['ffmpeg','-loglevel','error','-i',str(out/(name+'.png')),
            '-vf','scale=786:1520','-f','rawvideo','-pix_fmt','gray','-'])
    delta=[(i%786,i//786) for i,(a,b) in enumerate(zip(pixels('before'),pixels('fading'))) if a!=b]
    x,y,w,h=map(int,(out/'icon.txt').read_text().split()[1:5])
    assert delta and all(x<=a<x+w and y<=b<y+h for a,b in delta),(len(delta),delta[:3])
    replay(rows)
    print('PASS')
except Exception:
    print([s[:100] for s in trace()[-10:]])
    raise
finally:
    device.stdin.close()
    assert device.wait(timeout=20)==0
