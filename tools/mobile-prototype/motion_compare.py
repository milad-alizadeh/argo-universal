"""Match moving dark capsules by measured leading edge. No time alignment inferred."""
from pathlib import Path
import json,subprocess,statistics,math

out=Path(__file__).resolve().parent/'.local'
def video(path,crop):
    data=subprocess.check_output(['ffmpeg','-loglevel','error','-i',path,'-vf',crop+',scale=320:160:flags=area,setpts=N','-fps_mode','passthrough','-pix_fmt','rgb24','-f','rawvideo','-'])
    size=320*160*3
    assert len(data)%size==0
    return [data[i:i+size] for i in range(0,len(data),size)]

def edge(frame):
    # Dark regular glass reduces blue on the first stripe of the original order.
    def blue(x):return statistics.median(frame[(y*320+x)*3+2] for y in range(77,83))
    if blue(10)<180: return None
    return next((x for x in range(34,80) if blue(x)<blue(10)-22),None)

movie=out/'motion.mov'
frames=video(movie,'crop=960:480:123:963:exact=1')
pts=list(map(float,subprocess.check_output(['ffprobe','-v','error','-show_entries','frame=pts_time','-of','csv=p=0',movie],text=True).split()))
assert len(frames)==len(pts)
ios=[(i,edge(f)) for i,f in enumerate(frames) if edge(f)!=None and edge(f)>=40]
print(ios)
matches=[]
for path,t0,t1,x0,x1 in json.loads((out/'motion.json').read_text()):
    path=out/Path(path).name
    rgb=out/('srgb-'+path.name)
    subprocess.run(['sips','-m','/System/Library/ColorSync/Profiles/sRGB Profile.icc',path,'--out',rgb],check=True,stdout=subprocess.DEVNULL)
    mac=video(rgb,'crop=640:320:73:592')[0]
    x=edge(mac)
    if x==None:continue
    idx,other=min(ios,key=lambda pair:abs(pair[1]-x))
    if abs(other-x)>2:continue
    samples=[]
    for j in range(160):
        for i in range(320):
            if max(abs(i+.5-x-120)-80,0)**2+(j+.5-80)**2>1600:continue
            start=(j*320+i)*3
            samples.append([abs(a-b) for a,b in zip(mac[start:start+3],frames[idx][start:start+3])])
    row=dict(mac=path.name,range_ms=[1000*t0,1000*t1],mac_edge=x,ios_edge=other,ios_index=idx,pts=pts[idx],
             mae=statistics.mean(c for pixel in samples for c in pixel),off_percent=100*sum(max(pixel)>12 for pixel in samples)/len(samples))
    print(row)
    matches.append(row)
    subprocess.run(['ffmpeg','-loglevel','error','-y','-i',movie,'-vf',f'select=eq(n\\,{idx})','-frames:v','1',out/f'ios-motion-{idx}.png'],check=True)
(out/'matched.json').write_text(json.dumps(dict(edges=ios,matches=matches),indent=2))
