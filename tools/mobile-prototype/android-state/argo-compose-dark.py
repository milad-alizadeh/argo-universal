"""Switch the device between light and dark under Argo's Compose field components."""
import json,shutil,subprocess,sys,tempfile,time
from pathlib import Path
from picture import Picture

out=Path(tempfile.mkdtemp(dir='.local/matched',prefix='android-argo-compose-dark-'))
print(out,flush=True)
device=subprocess.Popen([sys.executable,'device.py'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
times={}

def call(op,name=None,**kw):
    begin=time.perf_counter_ns()
    print(json.dumps(dict(op=op,**kw)),file=device.stdin,flush=True)
    result=json.loads(device.stdout.readline())
    if name: times[name]=round((time.perf_counter_ns()-begin)/1e6,2)
    assert result.get('error') is None,(op,kw,result)
    return result

def app(op,name=None,**kw):
    return call(op,name,app='argo',full=True,**kw)

def capture(name):
    path=out/(name+'.png')
    shutil.copy(app('screenshot',source='composeWindow')['file'],path)
    return Picture(path)

def page(name):
    # A pixel of the page beside a group's title, which the app's Screen paints with its content colour.
    raw=subprocess.check_output(['ffmpeg','-loglevel','error','-i',str(out/(name+'.png')),'-f','rawvideo','-pix_fmt','rgb24','-'])
    assert len(raw)==786*1704*3,len(raw)
    at=(1600*786+600)*3
    return tuple(raw[at:at+3])

def header(name):
    # A pixel of the toolbar beside the title: React Navigation's card colour from the app's theme.
    raw=subprocess.check_output(['ffmpeg','-loglevel','error','-i',str(out/(name+'.png')),'-f','rawvideo','-pix_fmt','rgb24','-'])
    at=(56*786+600)*3
    return tuple(raw[at:at+3])

def style(value,name):
    # The device's setting, as Android broadcasts it to every running app.
    window=call('systemAppearance',name,value=value)['windows']['argo']
    assert window['changed'] and window['set']['colorScheme']==['colorScheme',value],window

try:
    settings=app('open','launch_ms')['tree']
    assert settings['colorScheme']==['colorScheme','light'],settings
    light=capture('settings-light')
    style('dark','dark_ms')
    dark=capture('settings-dark')
    assert dark!=light
    # --color-content in the app's theme: neutral-50 in light, neutral-950 in dark.
    assert page('settings-light')==(250,250,250) and page('settings-dark')==(10,10,10)
    # The stack header follows: the same content colour behind the title.
    assert header('settings-light')==(250,250,250) and header('settings-dark')==(10,10,10)
    toggle='switch.follow-up-suggestions'
    app('tap',target='button.composer',until={'id':toggle,'enabled':True})
    composer=capture('composer-dark')
    app('tap',target='button.auto-compact',until={'id':'button.cancel','enabled':True})
    dialog=capture('dialog-dark')
    # The dialog is a second Android window. It follows the device too.
    style('light','dialog_light_ms')
    assert capture('dialog-light') not in (dialog,composer)
    style('dark','dialog_dark_ms')
    assert capture('dialog-dark-again')==dialog
    app('tap',target='button.cancel',until={'id':'button.auto-compact','enabled':True})
    assert capture('composer-dark-again')==composer
    frame=app('inspect')['frame']
    app('hardwareBack',at=frame,until={'id':'button.composer'})
    assert capture('settings-dark-again')==dark
    style('light','light_ms')
    assert capture('settings-light-again')==light
    logs=app('logs')['logs']
    schemes=[s.split()[-1] for s in logs if s.startswith('source Compose scheme ')]
    assert schemes[0]=='light' and 'dark' in schemes and schemes[-1]=='light',schemes
    (out/'times.json').write_text(json.dumps(times,indent=2))
    print(times)
    print('PASS argo compose dark')
finally:
    device.stdin.close()
    assert device.wait(timeout=20)==0
