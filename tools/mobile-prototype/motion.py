"""Capture only this test window during motion. Exclude this run from benchmarks."""
import ctypes,json,os,pathlib,subprocess,time

os.chdir(pathlib.Path(__file__).parent)
if not ctypes.CDLL('/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics').CGPreflightScreenCaptureAccess():
    raise SystemExit('No existing window capture access')
p=subprocess.Popen(['bash','run.sh','--glass','--agent'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
def call(**req):
    print(json.dumps(req),file=p.stdin,flush=True)
    result=json.loads(p.stdout.readline())
    if 'error' in result:raise RuntimeError(result)
    return result

try:
    call(op='launch',until={'id':'glass','value':'regular'})
    window=int(next(l for l in call(op='logs')['logs'] if l.startswith('surface ')).split()[1])
    call(op='tap',target='reverse',until={'id':'stripe.0','value':'#30ba91'})
    call(op='screenshot')
    start=time.perf_counter()
    call(op='tap',target='reverse',until={'id':'theme','value':'dark'})
    frames=[]
    for i in range(20):
        x=call(op='inspect')['tree']['box'][1]
        path=f'.local/motion-{i}.png'
        begin=time.perf_counter()-start
        subprocess.run(['/usr/sbin/screencapture','-x','-o','-l',str(window),path],check=True)
        frames.append([path,begin,time.perf_counter()-start,x,call(op='inspect')['tree']['box'][1]])
        if x=='72':break
    print(frames)
    pathlib.Path('.local/motion.json').write_text(json.dumps(frames))
finally:
    p.stdin.close()
    p.wait(timeout=8)
