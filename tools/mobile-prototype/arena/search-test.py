"""Local native Arena guest regression. No screenshots or network needed."""
import json
import os
from pathlib import Path
import subprocess

directory = Path(__file__).resolve().parent
steps = [json.loads(line) for line in (directory / 'search.jsonl').read_text().splitlines()]
commands = ''.join(json.dumps(cmd) + '\n' for cmd in steps if cmd['op'] != 'screenshot')
result = subprocess.run(['bash', 'run.sh'], cwd=directory, input=commands,
                        env=dict(os.environ, ARENA_NORMAL='1', ARENA_MEDIA='0'),
                        text=True, stdout=subprocess.PIPE, timeout=90, check=True)
(directory / '.local' / 'search-test.jsonl').write_text(result.stdout)
rows = [json.loads(line) for line in result.stdout.splitlines()]
for row in rows:
    assert 'error' not in row, row
home, opened, typed, cleared, returned, diagnostics = rows
trigger = 'button.homescreen-searchboxbutton'
cross = 'button.searchbox-crossbutton'
assert trigger in home['tree']
assert trigger not in opened['tree'] and opened['tree']['focus'][1] == 'focused'
assert opened['tree']['search'][2] == ''
assert typed['set']['search'][2] == 'rookie' and cross in typed['set']
assert cleared['set']['search'][2] == '' and cross in cleared['remove']
assert trigger in returned['tree'] and 'search' not in returned['tree']
logs = diagnostics['logs']
for source in ('index.js', 'src/screens/tabs/Home/index.tsx',
               'src/screens/independent/SearchHistory/index.tsx',
               'src/components/SearchBox/index.tsx',
               'assets/images/icons/search/SearchCrossIcon.tsx',
               'navigation state HomeScreen', 'native measure 0 0 393 760 0 0'):
    assert 'source ' + source in logs, source
events = [line for line in logs if line.startswith(('source input ', 'source RN field '))]
assert events == [
    'source input RCTUITextField RCTBackedTextFieldDelegateAdapter',
    'source RN field begin', 'source RN field shouldChange 0 0',
    'source RN field change', 'source RN field selection 6 0', 'source RN field end',
], events
print('Arena guest Home → Search → rookie → clear → Home passed')
