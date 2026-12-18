"""Validate RNSScreen native events against the values read back in JS."""
from collections import defaultdict

def verify_progress(events, root, child, *more):
    native, js = [], []
    sections = []
    for line in events:
        parts = line.split()
        if line.startswith(('source navigation push ', 'source navigation pop ')):
            sections.append([line, defaultdict(list), 0])
        elif line.startswith('source RNSScreen progress '):
            tag, value, closing, forward = parts[3],float(parts[4]),parts[6],parts[8]
            native.append((tag,value,closing,forward))
            assert not sections[-1][2]
            sections[-1][1][tag,closing,forward].append(value)
        elif line.startswith('source animated progress '):
            js.append((parts[3],float(parts[4]),parts[5],parts[6]))
        elif line=='source RNSScreenStack finish':
            sections[-1][2]+=1
    assert len(native)==len(js)
    for (tag,v,c,f),(node,w,closing,forward) in zip(native,js,strict=True):
        assert (tag,c,f)==(node,closing,forward) and abs(v-w)<0.000501
    path = [root, child, *more]
    expected = [('push animated 0', {(root,'0','1')})]
    expected.extend(('push animated 1', {(a,'1','1'),(b,'0','1')}) for a,b in zip(path,path[1:]))
    expected.extend(('pop animated 1', {(a,'0','0')}) for a in reversed(path[:-1]))
    for (command,series,ends),(action,keys) in zip(sections,expected,strict=True):
        assert command=='source navigation '+action and ends==1
        assert series.keys()==keys
        for values in series.values():
            assert values==sorted(values) and values[0]==0 and values[-1]==1
            if action.endswith('1'): assert any(0<v<1 for v in values)
            else: assert values==[0,1]
    frames=[]
    for s in events:
        if s in ('source navigation push animated 1','source navigation pop animated 1'):
            frames.append(('1' if 'push' in s else '-1',[]))
        if s.startswith('source stackFrame '):
            direction,_,progress=s.split()[2:]
            assert direction==frames[-1][0]
            frames[-1][1].append(float(progress))
    for _,values in frames:
        assert values==sorted(values) and values[-1]==1 and any(0<p<1 for p in values),values
    return len(js)
