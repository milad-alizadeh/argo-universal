"""Exercise retained app state and preserve only the two local test windows."""
import json, os, subprocess, tempfile, shutil
from pathlib import Path
os.chdir(Path(__file__).resolve().parent.parent)
out=Path(tempfile.mkdtemp(prefix="scene-",dir=".local/matched"))
print(out,flush=True)
def drive(app):
 arena=app=='arena'
 cmd=['bash','arena/run.sh'] if arena else ['bash','run.sh','--paired','--agent']
 key='button.homescreen-searchboxbutton' if arena else 'button.composer'
 screen='HomeScreen' if arena else 'Settings'
 cond=dict(id=key,enabled=True)
 expected=Path('arena/.local/agent.png' if arena else '.local/agent.png').resolve()
 host=subprocess.Popen(cmd,env=dict(os.environ,**({'ARENA_NORMAL':'1'} if arena else {})),stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
 def request(op,**args):
  host.stdin.write(json.dumps(dict(op=op,timeout_ms=9500,**args))+'\n')
  host.stdin.flush()
  r=json.loads(host.stdout.readline())
  if op=='logs':
   r={'events':[line for line in r['logs'] if line.startswith(('source AppState.js','source RCTAppState','source Argo foreground','source encrypted resume','source encrypted system.info'))]}
  if op=='screenshot':
   assert Path(r.pop('file')).resolve()==expected
  with (out/(app+'.jsonl')).open('a') as f:print(json.dumps(dict(op=op,**r)),file=f)
  print(app,op,r.get('frame'),r.get('state'),r.get('error'),r.get('events',''),flush=True)
  return r
 def shot(name):
  request('screenshot')
  shutil.copyfile(expected,out/(app+'-'+name+'.png'))
 try:
  before=request('launch',until=cond)['tree']
  assert before['screen'][1]==screen
  shot('before')
  assert request('background')['state']=='background'
  hidden=request('inspect')
  assert hidden.get('error')=='app is backgrounded' and 'tree' not in hidden
  after=request('foreground',until=cond,full=True)
  assert after['state']=='active' and after['tree']==before
  assert request('inspect')['tree']==before
  shot('after')
  assert (out/(app+'-before.png')).read_bytes()==(out/(app+'-after.png')).read_bytes()
  for _ in range(2):
   assert request('background')['state']=='background'
   assert request('foreground',until=cond,full=True)['tree']==before
  if arena:
   assert request('tap',target=key,until={'id':'focus','value':'focused'})['tree']['screen'][1]=='SearchHistory'
  else:
   assert request('tap',target=key,until={'id':'picker.auto-compact'})['tree']['screen'][1]=='Composer'
 finally:
  events=request('logs')['events']
  host.stdin.close()
  host.wait(timeout=8)
 for prefix in ('source RCTAppState ', 'source AppState.js '):
  assert [s.removeprefix(prefix) for s in events if s.startswith(prefix)]==['inactive','background','active']*3
 if not arena:
  assert events.count('source encrypted resume system.info open')==3
for app in ['argo','arena']:
 drive(app)
