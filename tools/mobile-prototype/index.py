"""Inventory only. No vendor code or assets are inputs to the host."""
from pathlib import Path
import hashlib, html, re

base=Path(__file__).parent
local=base/'.local'
def source(name):
    return (local/name).read_text()
docs=source('llms-full.txt')
index=re.findall(r'^- \[.*?\]\((https://peachsim.com/docs/[^)]+)\)',source('llms.txt'),re.M)
pages=list(re.finditer(r'^URL: (https://peachsim.com/docs/\S+)',docs,re.M))
assert len(index)==len(pages)==118 and set(index)=={m[1] for m in pages}
headings=re.findall(r'<(h[123])[^>]*>(.*?)</h[123]>',source('why'),re.S)
assert len(headings)==37
anchors=iter(re.findall(r' id="([a-z]+)"',source('why')))
with (base/'sources.md').open('w') as out:
    print('# Public reading index\n\nDecember 16, 2026. Local snapshots and SHA-256 digests.\n',file=out)
    for name in ['why','llms.txt','llms-full.txt']:
        print(f'- [{name}](https://peachsim.com/{name}) `{hashlib.sha256((local/name).read_bytes()).hexdigest()}`',file=out)
    print('\n## White paper\n',file=out)
    for level,title in headings:
        if level=='h2':
            anchor=next(anchors)
            print(f'- [{html.unescape(title)}](https://peachsim.com/why#{anchor})',file=out)
        if level=='h3':
            print('  - '+html.unescape(title),file=out)
    print('\n## Manual\n\nEach range runs from its URL to the next chapter in the full text. All 118 links in the directory matched.\n',file=out)
    for i,m in enumerate(pages):
        start=docs.count('\n',0,m.start())+1
        end=docs.count('\n',0,pages[i+1].start()) if i+1<len(pages) else len(docs.splitlines())
        print(f'- [{m[1].split("/docs/")[1]}]({m[1]}) L{start}–{end}',file=out)
