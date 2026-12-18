"""Compare the API 37 keyboard reference with one completed Argo inset trace."""
import json,runpy,sys
from pathlib import Path

base=Path(__file__).resolve().parent
compare=runpy.run_path(str(base/'android-emulator-compare.py'))['compare']
out=Path(sys.argv[1])
reference=base.parent/'.local/device'
assert (out/'times.json').exists() and (out/'insets.json').exists()
result={}
for page in ['digits','address']:
    source=reference/(page+'.png')
    target=out/source.name
    result[page]={name:compare(source,target,(0,48,786,bottom)) for name,bottom in
                  [('above_keyboard',1098),('including_keyboard',1656)]}
print(json.dumps(result,indent=2))
(out/'comparison.json').write_text(json.dumps(result,indent=2)+'\n')
