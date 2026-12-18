"""One short use of Argo, for the JDK to record what a launch loads: open, push, dialog, Back."""
import json,subprocess,sys

device=subprocess.Popen([sys.executable,'device.py'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)

def call(op,**kw):
    print(json.dumps(dict(op=op,app='argo',full=True,**kw)),file=device.stdin,flush=True)
    result=json.loads(device.stdout.readline())
    assert not result.get('error'),(op,kw,result)
    return result

try:
    call('open')
    call('tap',target='button.composer',until={'id':'button.auto-compact','enabled':True})
    call('tap',target='button.auto-compact',until={'id':'button.cancel','enabled':True})
    call('tap',target='button.cancel',until={'id':'button.auto-compact','enabled':True})
    call('back',until={'id':'button.composer'})
finally:
    device.stdin.close()
    # The JDK writes the cache as the host exits.
    assert device.wait(timeout=180)==0
