"""Compare the archived iOS reference with the same focused Argo code form."""
import json
from pathlib import Path
import subprocess
import sys

WIDTH, HEIGHT = 1206, 2622


def decode(path):
    pixels = subprocess.check_output(['ffmpeg','-loglevel','error','-threads','1','-i',str(path),
                                      '-pix_fmt','rgb24','-f','rawvideo','-'])
    if len(pixels)!=WIDTH*HEIGHT*3:
        raise ValueError('Expected the 402 by 874 phone at 3x')
    return pixels


def differences(a,b,start,end,left=0,right=WIDTH):
    changed = over = maximum = 0
    for y in range(start,end):
        offset = (y*WIDTH+left)*3
        row = slice(offset,offset+(right-left)*3)
        if a[row]==b[row]:
            continue
        for i in range(offset,offset+(right-left)*3,3):
            if a[i:i+3]==b[i:i+3]:
                continue
            delta = max(abs(a[j]-b[j]) for j in range(i,i+3))
            changed += 1
            over += delta>12
            maximum = max(maximum,delta)
    return dict(pixels=(end-start)*(right-left),changed=changed,over12=over,max_channel=maximum)


def compare(stock,trial):
    a,b = decode(stock),decode(trial)
    bands = {name:differences(a,b,start,end) for name,start,end in [
        ('status_including_code_top',0,186),('header',186,348),('form',348,1716),
        ('keyboard',1716,HEIGHT)]}
    # The first cell and the live clock overlap. Report this nested crop separately.
    bands['first_digit_crop'] = differences(a,b,123,171,132,186)
    # Status band outside the live clock's 38..126 by 15..50 pt slot.
    parts = [differences(a,b,*r) for r in [(0,45),(45,150,0,114),
                                            (45,150,378,WIDTH),(150,186)]]
    bands['status_outside_clock'] = {
        k:(max if k=='max_channel' else sum)(part[k] for part in parts)
        for k in parts[0]}
    return bands


if __name__=='__main__':
    trial = Path(sys.argv[1])
    print(json.dumps({name:compare(Path('.local')/stock,trial/(name+'.png'))
                      for name,stock in [('manual','ios-code.png'),('2_key','ios-digit.png')]},indent=2))
