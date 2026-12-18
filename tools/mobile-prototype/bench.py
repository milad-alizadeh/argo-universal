"""Local prototype measurement. Start new processes, never clear system caches."""
import json, os, pathlib, re, statistics, subprocess, time

os.chdir(pathlib.Path(__file__).parent)
out = pathlib.Path('.local')
out.mkdir(exist_ok=True)
def command(*args):
    return subprocess.check_output(args, text=True).strip()

def rss(pid):
    return int(command('ps', '-o', 'rss=', '-p', str(pid)))

def sample(i):
    env = dict(os.environ, SAMPLE_RSS='1')
    env.pop('COMPOSER', None)
    with (out / f'run-{i}.log').open('w') as f:
        t = time.perf_counter_ns()
        with subprocess.Popen(['.local/host', '.local'], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                              stderr=f, env=env, text=True) as proc:
            rows = []
            for line in proc.stdout:
                elapsed = (time.perf_counter_ns()-t)/1000000
                print(line, file=f, end='')
                fields = {k:int(v) for k,v in re.findall(r'(\w+)=(\d+)',line)}
                if 'inspectable_us' in fields:
                    host, js = fields['pid'],fields['child']
                    assert proc.pid == host
                    parts = [rss(host),rss(js)]
                    # esbuild's service belongs to the bridge and remains resident.
                    children = subprocess.run(['pgrep','-P',str(js)],capture_output=True,text=True)
                    parts += [rss(p) for p in children.stdout.split()]
                    print("sampled",file=proc.stdin,flush=True)
                    info = dict(launch_ms=elapsed,main_ms=fields['inspectable_us']/1000,
                                rss_kib=parts, sum_mib=sum(parts)/1024)
                if 'reload_us' in fields: info['reload_ms']=fields['reload_us']/1000
                if fields.get('input_us'):
                    rows.append([fields['input_us']/1000, fields['paint_us']/1000])
            assert proc.wait()==0 and len(rows)==21 and 'reload_ms' in info
            return dict(**info, input_and_paint_ms=rows[:20])

def summary(values):
    ordered = sorted(values)
    return dict(n=len(values),median=statistics.median(values),p95=ordered[(len(values)*95-1)//100])

t = time.perf_counter_ns()
subprocess.run(['bash','run.sh','--build'],check=True)
build = (time.perf_counter_ns()-t)/1000000
samples = [sample(i) for i in range(6)]
warm = samples[1:]
result = dict(revision=command('git','rev-parse','HEAD'),mac=command('sysctl','-n','machdep.cpu.brand_string'),
              os=command('sw_vers','-productVersion'),node=command('node','-v'),
              build_ms=build,first=samples[0]['launch_ms'],
              launch_ms=summary([s['launch_ms'] for s in warm]),
              reload_ms=summary([s['reload_ms'] for s in warm]),
              rss_mib=summary([s['sum_mib'] for s in warm]),
              input_ms=summary([r[0] for s in warm for r in s['input_and_paint_ms']]),
              paint_ms=summary([r[1] for s in warm for r in s['input_and_paint_ms']]))
print(json.dumps(result,indent=2))
(out/'measurements.json').write_text(json.dumps(dict(**result,samples=samples),indent=2)+'\n')
