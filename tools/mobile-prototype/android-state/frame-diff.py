"""Count changing pixels in the trailing switch, excluding the text and navigation."""
import json,statistics,subprocess,sys
from pathlib import Path

out=Path(sys.argv[1])
def pixels(name):
    return subprocess.check_output(['ffmpeg','-loglevel','error','-i',str(out/name),
        '-vf','crop=160:144:610:192','-f','rawvideo','-pix_fmt','rgb24','-'])

def changed(a,b):
    assert len(a)==len(b)==160*144*3
    return sum(abs(a[i]-b[i])>12 or abs(a[i+1]-b[i+1])>12 or abs(a[i+2]-b[i+2])>12
               for i in range(0,len(a),3))

# Light theme on the pinned 786 px window. Sample the middle scanline of
# the track to isolate the contrasting thumb from the row's press ripple.
def thumb(frame):
    bright=frame[(56*160+15)*3]<128
    xs=[x for x in range(13,107) if (frame[(56*160+x)*3]>180)==bright]
    assert 20<=len(xs)<=55,xs
    return 610+statistics.mean(xs)

before,after=map(pixels,['before.png','after.png'])
assert changed(before,after)>100
if out.name!='reverse':
    assert changed(before,pixels('restored.png'))==0
rows=[]
previous=before
for i,t,ns in json.loads((out/'frames.json').read_text()):
    frame=pixels(f'frame-{i}.png')
    rows.append(dict(index=i,thumb_x=thumb(frame),virtual_ns=t,render_ns=ns,vs_previous=changed(frame,previous),
                     vs_before=changed(frame,before),vs_after=changed(frame,after)))
    previous=frame
(out/'motion.json').write_text(json.dumps(rows,indent=2))
print('Changed pixels from final by frame', [r['vs_after'] for r in rows])
print('Median diagnostic traversal ms',statistics.median(r['render_ns'] for r in rows)/1e6)
assert len(rows)==54 and all(r['vs_after']==0 for r in rows[-3:])
assert sum(r['vs_previous']>12 and min(r['vs_before'],r['vs_after'])>12 for r in rows)>=2
start,end=thumb(before),thumb(after)
assert abs(start-end)>32
assert abs(rows[0]['thumb_x']-start)<=1 and abs(rows[-1]['thumb_x']-end)<=1
assert len({r['thumb_x'] for r in rows if min(start,end)+1<r['thumb_x']<max(start,end)-1})>=3
print('Thumb x', [r['thumb_x'] for r in rows[:12]])
subprocess.run(['ffmpeg','-y','-loglevel','error','-i',str(out/'frame-%d.png'),'-vf',
    "select='eq(n,0)+eq(n,4)+eq(n,7)+eq(n,11)+eq(n,20)+eq(n,34)',crop=160:144:610:192,tile=3x2",
    '-frames:v','1',str(out/'strip.png')],check=True)
print('PASS switch motion')
