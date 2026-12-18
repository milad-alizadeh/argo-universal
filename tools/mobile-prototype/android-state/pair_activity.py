"""Register a fresh Android Activity against the isolated loopback Server."""
import json
import os
from pathlib import Path
import secrets
import shutil
import subprocess
import sys
import tempfile
import time

out=Path(tempfile.mkdtemp(dir='.local/matched',prefix='android-registration-'))
print(out,flush=True)
env=dict(os.environ, PROBE_CLAIM='Android-'+secrets.token_hex(12),
         PROBE_OPEN_TARGET='button.continue', PROBE_COMPOSE_LABELS='1')
device=subprocess.Popen([sys.executable,'device.py'],env=env,stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)


def call(stage,op,**kwargs):
    start=time.perf_counter_ns()
    print(json.dumps(dict(op=op,app='argo',full=True,timeout_ms=10000,**kwargs)),file=device.stdin,flush=True)
    reply=json.loads(device.stdout.readline())
    elapsed=(time.perf_counter_ns()-start)/1e6
    # Don't archive the ticket, address, claim or registration.
    if 'error' in reply:
        print(stage,'failed',str(reply['error']).split(':')[0][:48],flush=True)
        raise RuntimeError(stage)
    if op!='logs':
        row=dict(stage=stage,ms=round(elapsed,3),frame=reply['frame'])
        with (out/'actions.jsonl').open('a') as f:
            print(json.dumps(row),file=f)
        print(row,flush=True)
    return reply


def capture(name):
    shot=call(name,'screenshot',source='composeWindow')
    shutil.copy(shot['file'],out/(name+'.png'))


def tap(stage,key,until):
    return call(stage,'tap',target='button.'+key,until={'id':until})['tree']


def submit(owner):
    invite=json.loads(owner.stdout.readline())
    if not invite['address'].startswith('127.0.0.1:'):
        raise RuntimeError('non-local server')
    call('address','type',target='input.text',text=invite['address'],
         until={'id':'input.text','value':invite['address']})
    tap('save','ok','input.code')
    call('code','type',target='input.code',text=invite['ticket'],
         until={'id':'input.code','value':invite['ticket']})
    print('submit',file=owner.stdin,flush=True)
    if owner.stdout.readline().strip()!='armed':
        raise RuntimeError('owner not armed')
    check={'all':[{'visibleLabel':'Waiting for approval'},{'id':'button.cancel'}]}
    waiting=call('submit','tap',target='button.connect',until=check)['tree']
    if 'input.code' in waiting or 'input.text' in waiting:
        raise RuntimeError('unexpected entry screen')
    capture('waiting')
    print('verified-waiting',file=owner.stdin,flush=True)
    if owner.stdout.readline().strip()!='allowed':
        raise RuntimeError('approval failed')
    ready=call('approved','wait',until={'id':'button.composer','enabled':True})['tree']
    if ready['screen'][1]!='Settings':
        raise RuntimeError('expected Settings')
    capture('settings')
    logs=call('transport','logs')['logs']
    if not any(line.startswith('source encrypted system.info') for line in logs):
        raise RuntimeError('encrypted RPC not observed')
    (out/'verified.json').write_text(json.dumps(dict(platform='android',waiting=True,encrypted_rpc=True)))
    print('PASS fresh Android registration and encrypted RPC')


try:
    call('launch','open')
    tap('manual','enter-code-instead','input.code')
    tap('dialog','address','input.text')
    owner=subprocess.Popen(['node','ios-argo/pair.mjs','--android'],env=env,stdin=subprocess.PIPE,
                           stdout=subprocess.PIPE,text=True)
    try:
        submit(owner)
    finally:
        if owner.poll() is None: owner.terminate()
        owner.wait(timeout=5)
except Exception:
    try:
        snapshot=call('diagnostic','inspect')
        print('controls',[key for key in snapshot['tree'] if key.startswith(('button.','screen','window.'))])
        if not any(key.startswith('input.') for key in snapshot['tree']):
            capture('failed-screen')
        print('labels',[row[1] for row in snapshot['tree'].values() if row[0]=='label' and row[1].isalpha()])
        for line in call('diagnostic','logs')['errors'][-15:]:
            if 'Error' in line and not line.startswith('logAndroidFramework'):
                print(line.split(':')[0][:90])
    except Exception:
        pass
    raise
finally:
    device.stdin.close()
    device.wait(timeout=20)
