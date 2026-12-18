"""Register the 320x160 pt scene independently of status and title bars."""
import json, pathlib, subprocess, statistics

out=pathlib.Path(__file__).resolve().parent/'.local'
def scene(path,scale):
    converted=path.with_name("srgb-"+path.name)
    subprocess.run(["sips","-m","/System/Library/ColorSync/Profiles/sRGB Profile.icc",path,"--out",converted],check=True,stdout=subprocess.DEVNULL)
    path=converted
    w,h=map(int,subprocess.check_output(['ffprobe','-v','error','-show_entries','stream=width,height','-of','csv=p=0',path],text=True).strip().split(','))
    data=subprocess.check_output(['ffmpeg','-loglevel','error','-i',path,'-f','rawvideo','-pix_fmt','rgb24','-'])
    def pixel(x,y):
        i=3*(x+y*w)
        return data[i:i+3]
    y0=next(y for y in range(h//4,h*3//4) if max(pixel(w//2,y))-min(pixel(w//2,y))>60)
    x0=(w-320*scale)//2
    def point(x,y):
        pixels=[pixel(x0+x*scale+dx,y0+y*scale+dy) for dx in range(scale) for dy in range(scale)]
        return [sum(channel)/len(pixels) for channel in zip(*pixels)]
    return point
def compare(name):
    mac,ios=[scene(out/f'{system}-{name}.png',scale) for system,scale in [('mac',2),('ios',3)]]
    cx=192 if name in ('dark','night') else 160
    samples={'capsule':[],'backdrop':[]}
    for y in range(160):
        for x in range(320):
            inside=max(abs(x+.5-cx)-80,0)**2+(y+.5-80)**2<=40**2
            samples['capsule' if inside else 'backdrop'].append([abs(a-b) for a,b in zip(mac(x,y),ios(x,y))])
    return {key:dict(mae=round(statistics.mean(c for pixel in v for c in pixel),3),off_percent=round(100*sum(max(pixel)>12 for pixel in v)/len(v),2)) for key,v in samples.items()}
if __name__=='__main__':
    result={n:compare(n) for n in ('regular','reversed','dark','night')}
    print(result)
    (out/'rgb.json').write_text(json.dumps(result,indent=2))
