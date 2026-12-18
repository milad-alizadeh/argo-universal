"""Compare simulator captures with an Android emulator's, pixel by pixel.

usage: android-emulator-compare.py DEVICE.png SIMULATOR.png [LEFT TOP RIGHT BOTTOM]

Both are 786x1704. The status bar and the gesture bar are the system's and are left out.
"""
import json,subprocess,sys

W,H,BAR=786,1704,48

def pixels(path):
    data=subprocess.check_output(['ffmpeg','-loglevel','error','-i',path,'-f','rawvideo','-pix_fmt','rgb24','-'])
    assert len(data)==W*H*3,(path,len(data))
    return data

def compare(device,simulator,box=(0,BAR,W,H-BAR)):
    a,b=pixels(device),pixels(simulator)
    left,top,right,bottom=box
    total=off=far=summed=0
    bounds=[W,H,0,0]
    for y in range(top,bottom):
        for x in range(left,right):
            i=3*(y*W+x)
            d=max(abs(a[i]-b[i]),abs(a[i+1]-b[i+1]),abs(a[i+2]-b[i+2]))
            total+=1
            summed+=d
            off+=d>12
            if d>64:
                far+=1
                bounds=[min(bounds[0],x),min(bounds[1],y),max(bounds[2],x+1),max(bounds[3],y+1)]
    return dict(mean=round(summed/total,3),over_12_percent=round(100*off/total,3),
                over_64_percent=round(100*far/total,3),over_64_bounds=bounds if far else None)

if __name__=='__main__':
    box=tuple(map(int,sys.argv[3:7])) if len(sys.argv)>6 else (0,BAR,W,H-BAR)
    print(json.dumps(compare(sys.argv[1],sys.argv[2],box)))
