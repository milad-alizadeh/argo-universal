"""Compare two independent-host output paths, never a stock-device oracle."""
import json,subprocess,sys,tempfile
from pathlib import Path

def pixels(path):
    data=subprocess.check_output(['ffmpeg','-v','error','-i',str(path),'-pix_fmt','rgb24','-f','rawvideo','-'])
    assert len(data)==786*1520*3
    return data

def dark(data,x1,y1,x2,y2):
    return sum(max(data[i:i+3])<155 for y in range(y1,y2) for x in range(x1,x2) for i in [3*(786*y+x)])

def compare(folder):
    results={}
    with tempfile.TemporaryDirectory() as work:
        for name in ('home','profile','language','returned'):
            composite=folder/(name+'.png')
            output=Path(work)/'composite.png'
            subprocess.run(['sips','-m','/System/Library/ColorSync/Profiles/sRGB Profile.icc',str(composite),'--out',str(output)],check=True,stdout=subprocess.DEVNULL)
            a=pixels(output)
            b=pixels(folder/(name+'-window.png'))
            delta=[abs(x-y) for x,y in zip(a,b)]
            maxima=[max(delta[i:i+3]) for i in range(0,len(delta),3)]
            results[name]=dict(width=786,height=1520,pixelsDiffering=sum(x>0 for x in maxima),
                               pixelsOver12=sum(x>12 for x in maxima),maxChannelDelta=max(delta))
            if name=='home':
                assert dark(b,0,0,190,128)>0 and dark(b,670,22,760,110)>0
                field,=[n for n in json.loads((folder/'home-nodes.json').read_text()) if n.get('showingHint')]
                assert dark(b,*field['screenBoundsPx'])>0
            if name=='language':
                # The checkmark sits at the trailing edge of the selected en-US row.
                assert dark(b,650,154,720,220)>0 and dark(b,650,322,720,388)==0
    (folder/'srgb-comparison.json').write_text(json.dumps(results,indent=2))
    print(folder,results)

first,second=map(Path,sys.argv[1:])
for name in ('home','profile','language','returned'):
    for suffix in ('.png','-window.png'):
        assert (first/(name+suffix)).read_bytes()==(second/(name+suffix)).read_bytes()
compare(first)
