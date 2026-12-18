"""Exercise Android's ViewRoot clipping in a local offscreen window."""
from pathlib import Path
import base64
import json
import subprocess

script=Path(__file__).resolve().with_name('run.sh')
commands=[
    'mount :U2VhcmNo : 472 60 14 :c2Fucy1zZXJpZg== #182230 #667085 80 135',
    'draw 472 60 80 135', 'node',
    'replace 0 0 :Um9va2llIPCfj4A=', 'axSelect 7 9', 'node',
    'draw 472 60 800 135', 'node',
    'draw 472 60 24 90', 'node',
]
result=subprocess.run(['bash',str(script)],input='\n'.join(commands)+'\n',text=True,
                      stdout=subprocess.PIPE,check=True,timeout=20)
lines=result.stdout.splitlines()
assert len(lines)==len(commands)
nodes=[json.loads(base64.b64decode(line.split()[4][1:]))
       for op,line in zip(commands,lines) if op=='node']
assert [n['visible'] for n in nodes]==[True,True,False,True],nodes
assert nodes[0]['screenBoundsPx']==[80,135,552,195]
assert nodes[-1]['screenBoundsPx']==[24,90,496,150]
assert all(n['selection']==[7,9] and n['text']=='Rookie 🏀' for n in nodes[1:])
print(json.dumps(nodes,ensure_ascii=False,indent=2))
