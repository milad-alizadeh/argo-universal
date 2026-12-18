"""Verify that the Composer edge is present at the sampled layer x."""
import json
from pathlib import Path
import statistics
import subprocess
import sys
from motion import audit

def edge(pixels, expected, dark=False):
    width = 1206
    if len(pixels) != width*2622 or not width*.2 <= expected <= width*.8:
        raise ValueError('Expected an interior edge in the 3x phone capture')
    # Across the lower body the incoming grouped page contrasts with the
    # outgoing page is shaded. Ignore header chrome and rounded corners.
    def brightness(x):
        return statistics.median(pixels[900*width+x:2160*width+x:width])
    center = round(expected)
    sign = -1 if dark else 1
    jump, x = max((sign*(brightness(i)-brightness(i-1)),i)
                  for i in range(center-6,center+7))
    if abs(x-expected)>2 or jump<3:
        raise ValueError(f'No foreground edge at {expected:.2f}px (jump {jump} at {x})')
    return x

def decode(path):
    return subprocess.check_output(['ffmpeg','-loglevel','error','-threads','1','-i',str(path),
                                    '-pix_fmt','gray','-f','rawvideo','-'])

def check(trial):
    report = audit(trial)
    for name, row in report.items():
        if not row['passed']:
            raise ValueError('Missing animated slide')
        if name not in ('Composer','back'):
            continue  # Only the first push and final pop request archives.
        events = json.loads((trial/(name+'-frames.json')).read_text())
        [(t,_,pos,cost,count)] = [e for e in events if e[1]=='snapshot']
        kind = 'Appear' if name=='Composer' else 'Disappear'
        start, end = [next(e for e in events if e[1]==prefix+kind+':')
                      for prefix in ('viewWill','viewDid')]
        if not (count and start[0]<=t<=end[0] and start[2]==pos[0] and
                any(e[0]==t and e[1]=='tick' and pos in e[2] for e in events)):
            raise ValueError('Snapshot does not match moving foreground controller')
        expected = pos[1]*3
        style = trial/'composer-style.json'
        dark = style.exists() and json.loads(style.read_text())['window']==2
        x = edge(decode(trial/(name+'-motion.png')), expected,dark)
        row.update(expected_px=round(expected,3), measured_px=x, capture_ms=round(cost,3))
    return report

if __name__ == '__main__':
    print(json.dumps(check(Path(sys.argv[1])),indent=2))
