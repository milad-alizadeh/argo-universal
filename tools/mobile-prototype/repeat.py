"""Alternate fresh native component processes with warmed compiler caches."""
import os,pathlib,json,statistics,subprocess,math
os.chdir(pathlib.Path(__file__).parent)
out=pathlib.Path('.local')
records={'compose':[],'toggle':[]}
for i in range(5):
    for mode in list(records)[::1 if i%2 else -1]:
        subprocess.run(['python3','toggle.py','--metrics']+(['--compose'] if mode=='compose' else []),check=True)
        records[mode].append(json.loads((out/f'{mode}-metrics.json').read_text()))
(out/'native.json').write_text(json.dumps(records))
def dist(values):
    values=sorted(values)
    return [round(statistics.median(values),3),round(values[math.ceil(len(values)*.95)-1],3)]
for key,runs in records.items():
    print(key,'boot',dist(r['boot'] for r in runs),'rss',dist(sum(r['rss_kib'].values())/1024 for r in runs))
    for name,col in zip(['observe-action','action','request','response','service','inspect bytes'],zip(*(s for r in runs for s in r['samples'][2:]))):
        print(name,dist(col))
