"""Model-independent JSONL client and wall-time benchmark of equivalent flows."""
import json
import math
import os
from pathlib import Path
import statistics
import subprocess
import time

os.chdir(Path(__file__).parent)
clock = time.perf_counter_ns
out = Path('.local')
out.mkdir(exist_ok=True)
t0 = clock()
agent = subprocess.Popen(['bash', 'run.sh', '--agent'], stdin=subprocess.PIPE,
                         stdout=subprocess.PIPE)
observed = {}
revision = 0
seq = 0


def call(op, *, expect_error=False, **params):
    global revision, seq, observed
    seq += 1
    start = clock()
    wire = json.dumps(dict(id=seq, op=op, **params), separators=(',', ':')).encode()+b'\n'
    agent.stdin.write(wire)
    agent.stdin.flush()
    raw = agent.stdout.readline()
    result = json.loads(raw)
    assert result['id'] == seq and ('error' in result) == expect_error, result
    if 'tree' in result:
        observed = result['tree']
    else:
        for key in result.get('remove', []):
            del observed[key]
        observed.update(result.get('set', {}))
    revision = result.get('frame', revision)
    elapsed = (clock()-start)/1e6
    return dict(ms=elapsed, service_ms=result['us']/1000, request=len(wire),
                response=len(raw), paint_ms=result.get('paint_us',0)/1000), result


enter, back = 'button.enter-code-instead', 'button.scan-instead'


def cycle(mode):
    start = clock()
    data = {}
    for action, name, target, condition, text in [
        ('tap', 'enter', enter, 'code', None),
        ('type','digit','code','code','2'),
        ('type','address','address','address','localhost:4000'),
        ('tap','back',back,enter,None)
    ]:
        wall = clock()
        if mode=='observe':
            inspect,_ = call('inspect')
        assert target in observed
        args = dict(target=target, at=revision, until={'id':condition})
        if mode=='full':
            args['full'] = True
        if text:
            args['text'] = text
            args['until']['value'] = text
        data[name], _ = call(action, **args)
        assert condition in observed and (not text or observed[condition][2]==text)
        data[name]['observe_ms'] = (clock()-wall)/1e6
        data[name]['external_ms'] = data[name]['ms']-data[name]['service_ms']
        if mode=='observe':
            for part in ('request','response'):
                data[name][part]+=inspect[part]
    assert "code" not in observed and observed["screen"][1]=="Add a Server"
    data['total_ms'] = (clock()-start)/1e6
    return data


def dist(values):
    values = sorted(values)
    return dict(n=len(values),p50=round(statistics.median(values),4),
                p95=round(values[math.ceil(.95*len(values))-1],4))


def summary(samples):
    def stats(names):
        return {k:dist(row[n][k] for row in samples for n in names)
                for k in ('ms','observe_ms','service_ms','external_ms','paint_ms','request','response')}
    return dict(flow_ms=dist(row['total_ms'] for row in samples),
                tap=stats(['enter','back']), type=stats(['digit','address']),
                all=stats(['enter','digit','address','back']))


try:
    launch, _ = call('launch',until={'id':enter,'enabled':True},timeout_ms=10000)
    boot_ms = (clock()-t0)/1e6
    first = cycle('diff')
    samples = {'diff':[], 'full':[], 'observe':[]}
    for i in range(50):
        modes=list(samples)
        for mode in modes[i%3:]+modes[:i%3]:
            samples[mode].append(cycle(mode))
    checks = {}
    for name, params in [
        ('stale',dict(op='tap',target=enter,at=revision-1)),
        ('unsupported',dict(op='tap',target='button.unavailable')),
        ('timeout',dict(op='wait',until={'id':'unmounted'},timeout_ms=10))
    ]:
        _, reply = call(expect_error=True,**params)
        checks[name] = reply['error']
    call('wait',until={'id':enter,'enabled':True})
    check,_ = call('inspect',since=revision)
    shot,_ = call('screenshot')
    _,logs = call('logs')
    assert logs['errors']==list(checks.values()), logs['errors']
    result = dict(boot_ms=boot_ms,launch=launch,first=first,checks=checks,inspect=check,
                  screenshot=shot,**{k:summary(v) for k,v in samples.items()})
    (out/'agent-metrics.json').write_text(json.dumps(dict(result,raw=samples),indent=2)+'\n')
    print(json.dumps(result,indent=2))
finally:
    agent.stdin.close()
    agent.wait(timeout=10)
