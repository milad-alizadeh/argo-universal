"""Check the installed Expo UI Kotlin views in a Layoutlib window, without a device."""
import hashlib,json,subprocess,tempfile,time
from pathlib import Path

out=Path(tempfile.mkdtemp(dir='.local/matched',prefix='android-compose-'))
print(out,flush=True)
start=time.perf_counter()
host=subprocess.Popen(['bash','android-layout/compose/build.sh','--run'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=(out/'host.log').open('w'),text=True)
times={}

def call(line,name=None):
    begin=time.perf_counter()
    host.stdin.write(line+'\n')
    host.stdin.flush()
    reply=host.stdout.readline().strip()
    assert reply,'host closed, see '+str(out/'host.log')
    if name: times[name]=round((time.perf_counter()-begin)*1000,2)
    return reply

def text(tag,value):
    return ['TextView',tag,{'text':value},[]]

def slot(tag,name,child):
    return ['SlotView',tag,{'slotName':name},[child]]

def tree(on):
    switch=['SwitchView',7,{'value':on,'enabled':True,'nativeClickable':False},[]]
    row=[{'$type':'fillMaxWidth'},{'$type':'toggleable','value':on,'role':'switch','enabled':True}]
    link=[{'$type':'fillMaxWidth'},{'$type':'clickable','indication':True}]
    return ['HostView',1,{'colorScheme':'light','seedColor':'#5B5BD6'},[
        ['LazyColumnView',2,{'verticalArrangement':{'spacedBy':2},'contentPadding':{'start':16,'end':16,'top':16,'bottom':16}},[
            ['ListItemView',3,{'modifiers':row},[slot(4,'headlineContent',text(5,'Follow-up suggestions')),slot(6,'trailingContent',switch)]],
            ['ListItemView',8,{'modifiers':link},[slot(9,'headlineContent',text(10,'Composer'))]]]]]]

def shot(name):
    call('capture '+str(out/(name+'.png')))
    return hashlib.sha256((out/(name+'.png')).read_bytes()).hexdigest()

try:
    palette=json.loads(call('colors #5B5BD6 light','palette_ms'))
    times['boot_ms']=round((time.perf_counter()-start)*1000)
    assert palette['primary'].startswith('#') and palette!=json.loads(call('colors #5B5BD6 dark'))
    call('mount '+json.dumps(tree(False)),'mount_ms')
    assert json.loads(call('events'))==[{'tag':1,'name':'onLayoutContent','body':{'width':393,'height':760}}]
    off=shot('off')
    # The row owns input, as Argo's FieldToggle asks: its toggleable modifier answers, not the Switch.
    assert call('touch 670 96','touch_ms')=='true'
    assert json.loads(call('events'))==[{'tag':3,'name':'onGlobalEvent','body':{'payload':['toggleable',{}]}}]
    assert shot('unchanged')==off,'Compose changed a controlled value by itself'
    call('mount '+json.dumps(tree(True)),'update_ms')
    assert json.loads(call('events'))==[]
    on=shot('on')
    assert on!=off
    assert call('touch 200 220')=='true'
    assert json.loads(call('events'))==[{'tag':8,'name':'onGlobalEvent','body':{'payload':['clickable',{}]}}]
    # Removing a row unmounts its views; the remaining row keeps its place and still answers.
    less=tree(True)
    less[3][0][3].pop()
    call('mount '+json.dumps(less))
    assert shot('one')!=on
    touched=call('touch 200 220')
    assert json.loads(call('events'))==[],touched
    call('mount '+json.dumps(tree(False)))
    assert shot('again')==off
    log=(out/'host.log').read_text()
    assert 'source ExpoUIModule views' in log and '\tat ' not in log and 'captured in composition' not in log
    (out/'times.json').write_text(json.dumps(times))
    print(times)
    print('PASS compose')
finally:
    host.stdin.close()
    code=host.wait(timeout=20)
    assert code==0,code
