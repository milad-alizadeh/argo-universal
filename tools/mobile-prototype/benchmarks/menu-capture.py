"""Untimed snapshots for the same path as the menu benchmark."""
import hashlib,json,os,shutil,subprocess,tempfile
from pathlib import Path
import menu
os.chdir(Path(__file__).resolve().parent.parent)
out=Path(tempfile.mkdtemp(dir='.local/matched',prefix='guest-menu-'))
print(out,flush=True)
app=subprocess.Popen(['bash','arena/run.sh'],env=dict(os.environ,ARENA_NORMAL='1',ARENA_MEDIA='0',ARENA_LOCALE_TEST='1',PROBE_ACK='1'),stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
def request(payload):
    print(json.dumps(dict(payload,full=True,timeout_ms=8000)),file=app.stdin,flush=True)
    r=json.loads(app.stdout.readline())
    assert 'error' not in r,r.get('error')
    return r
hashes={}
def exchange(name,payload,screen):
    r=request(payload)
    assert r['tree']['screen'][1]==screen
    png=out/(name.replace(' ','-')+'.png')
    shutil.copy(request({'op':'screenshot'})['file'],png)
    digest=hashlib.sha256(png.read_bytes()).hexdigest()
    assert hashes.setdefault(screen,digest)==digest
    return r
try:
    exchange('Home',dict(op='launch',until=dict(id=menu.MENU,enabled=True)),menu.HOME)
    menu.drive(exchange,lambda *_:None)
    logs=request({'op':'logs'})['logs']
    (out/'trace.json').write_text(json.dumps(logs,indent=2))
    menu.verify(logs)
finally:
    app.stdin.close()
    app.wait(timeout=10)
