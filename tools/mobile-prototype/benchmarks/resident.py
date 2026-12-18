"""Snapshot the owned driver process tree, outside the timed interaction window."""
from pathlib import Path
import subprocess
from time import perf_counter_ns

def children(pid):
    ids=subprocess.run(['/usr/bin/pgrep','-P',str(pid)],capture_output=True,text=True)
    if ids.returncode not in (0,1): raise RuntimeError('Cannot identify child processes')
    return [int(x) for x in ids.stdout.split()]

def snapshot(process):
    start=perf_counter_ns()
    driver=process.pid
    assert process.poll() is None
    host,=children(driver)
    js,=children(host)
    workers=children(js)
    ids=[driver,host,js,*workers]
    output=subprocess.check_output(['/bin/ps','-o','pid=,ppid=,rss=,comm=','-p',','.join(map(str,ids))],text=True)
    rows={}
    for line in output.splitlines():
        pid,ppid,kib,name=line.split(None,3)
        rows[int(pid)]=(int(ppid),int(kib),Path(name).name)
    assert set(ids)==set(rows) and process.poll() is None
    assert rows[host][0]==driver and rows[js][0]==host and all(rows[w][0]==js for w in workers)
    values={key:rows[p][1] for key,p in zip(['adapter','host','js'],ids[:3])}
    values['workers']=sum(rows[p][1] for p in workers)
    return dict(rss_kib=values,total_mib=sum(values.values())/1024,
                executables=[rows[p][2] for p in ids],snapshot_ms=(perf_counter_ns()-start)/1e6)
