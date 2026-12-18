# Settled screen memory

17 December 2026, Apple M5 Pro, 48 GiB, macOS 27.2.1 arm64. [Raw data](../.local/matched/roundtrip-9knkwl53/samples.jsonl). Argo 1dd85ba48ed250626aad988ad9d94e4f1f8be156 and Arena Mobile 9c9ad6c309e8f1de3b715aac35f9fa909c5b23e3. Local changes only in prototype wiring. Run from tools/mobile-prototype with prebuilt binaries and the [isolated Server](../PAIRED.md) paired once.

```sh
PROBE_RSS=1 python3 benchmarks/roundtrip.py 5
```

Five fresh processes per workload, alternating. Argo reconnects to the same isolated Server. Arena uses the [guest menu](MENU.md) and local flag. The Python client snapshots after semantic settlement, outside each request. Snapshotting changes spacing between actions, so use the separate latency runs. The [sampler](resident.py) checks child relationships and reads RSS in KiB with ps for those PIDs only. Every snapshot showed Python adapter, Rust/AppKit host, Node and esbuild. The separate orchestrator, Argo Server, OS services and stock simulators are excluded. Shared pages may count multiple times. These are snapshots, not peak memory or unique physical footprint.

MiB, n=5 per row. Each column is calculated independently. Nearest-rank p95 is the sample maximum.

| Workload | Step | Python median | Host median | Node median | esbuild median | Sum median | Sum p95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| argo | launch | 21.6 | 90.4 | 154.5 | 23.2 | 289.3 | 290.5 |
| argo | foreground | 21.6 | 90.8 | 154.7 | 23.2 | 289.9 | 291.2 |
| argo | Composer | 21.6 | 97.8 | 160.7 | 23.2 | 302.9 | 304.0 |
| argo | toggle true | 21.6 | 98.1 | 160.8 | 23.2 | 303.5 | 304.4 |
| argo | toggle false | 21.6 | 98.1 | 160.8 | 23.2 | 303.6 | 304.5 |
| arena | launch | 21.4 | 94.2 | 154.5 | 55.9 | 325.7 | 330.0 |
| arena | foreground | 21.4 | 95.1 | 154.5 | 55.9 | 326.6 | 330.8 |
| arena | Home menu | 21.5 | 105.3 | 155.6 | 56.0 | 338.6 | 342.7 |
| arena | Language row | 21.5 | 106.2 | 156.0 | 56.0 | 342.3 | 344.8 |
| arena | Back to Profile | 21.6 | 105.2 | 156.2 | 56.0 | 340.7 | 343.8 |
| arena | Back to Home | 21.6 | 106.6 | 156.2 | 56.0 | 343.3 | 345.9 |
| arena | open Search | 21.6 | 119.8 | 156.3 | 56.0 | 356.4 | 359.2 |
| arena | type rookie | 21.6 | 120.2 | 156.3 | 56.0 | 356.8 | 359.6 |
| arena | clear | 21.6 | 121.3 | 156.4 | 56.0 | 357.9 | 360.7 |
| arena | dismiss | 21.6 | 121.4 | 156.5 | 56.0 | 358.1 | 360.8 |

## Fresh pairing check

The previous pair-local Run had stopped. A paired launch closed before first frame. Argo run.start created a new isolated test Server. Running bash pair-proof.sh paired over loopback and verified a toggle write and a second launch. [Settings](../.local/paired-settings.png) · [Composer before](../.local/paired-before.png) · [After](../.local/paired-after.png) · [Window recording](../.local/paired.mp4) · [Timing](../.local/paired-times.json). The movie is a window capture at variable intervals, unsuitable for frame-rate analysis. The [earlier samples](../.local/matched/previous-pair-py4ubz/) are separate.

