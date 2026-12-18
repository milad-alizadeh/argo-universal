# Local input and launch samples

[Stock control measurements](STOCK.md) and [host raw samples](../.local/matched/roundtrip-1g5ji7w6/samples.jsonl) are separate workloads. Same M5 Pro, macOS 27.2.1, 18 cores, 48 GiB. Argo 1dd85ba48ed250626aad988ad9d94e4f1f8be156, Arena 9c9ad6c309e8f1de3b715aac35f9fa909c5b23e3. No speed ratio is supported.

Run `python3 benchmarks/roundtrip.py 5` from tools/mobile-prototype with prebuilt hosts and the existing isolated pair-local fixture already paired. [Driver](roundtrip.py) alternates applications and closes each process after one trial. Argo reconnects via encrypted transport to the same local test Server, requires Composer to be actionable in Settings, opens Composer and toggles Follow-up suggestions twice to restore the starting value. Arena opens guest Home, invokes NavigationRef.push through an API, taps Back, opens Search, inserts rookie as one editor operation, clears and dismisses. No storefront or external account. The test is deterministic replay with no model in the timed path.

The clock starts at the Python client immediately before sending to the persistent JSON Lines API, or before process creation for launch. Ack ends at the adapter reader's monotonic timestamp for the Rust acknowledgement after AppKit event dispatch, editor insertion or forwarding push to JS. Toggle acknowledgement is for enqueueing mouse events. State ends on parsing a complete matching response after paint and any transition. These are two intervals from the same start. Inspection reads the latest committed semantic tree over IPC, without a new accessibility crawl. Launch includes shell, adapter, host and JS initialization with uncontrolled filesystem caches. There is no guest OS boot or equivalent foreground lifecycle on the independent host. Times exclude external tool dispatch, model inference and builds. The raw agent_us field measures adapter dispatch time, not model time.

## Independent host observations

Nearest-rank p95 is the maximum at n=5. Inspection samples are clustered four per process. Treat these as descriptive local timings only.

| Action | n | Ack median ms | Response median ms | Response p95 ms | Median bytes |
| --- | ---: | ---: | ---: | ---: | ---: |
| argo launch | 5 | — | 362.087 | 401.311 | 684 |
| argo inspect Settings | 20 | — | 0.091 | 0.132 | 680 |
| argo Composer | 5 | 0.472 | 37.254 | 38.675 | 489 |
| argo inspect Composer | 20 | — | 0.07 | 0.143 | 454 |
| argo toggle true | 5 | 0.53 | 7.796 | 8.251 | 487 |
| argo toggle false | 5 | 0.232 | 3.972 | 4.741 | 488 |
| arena launch | 5 | — | 739.575 | 929.163 | 572 |
| arena inspect Home | 20 | — | 0.056 | 0.137 | 568 |
| arena push API | 5 | 0.511 | 342.359 | 348.307 | 258 |
| arena inspect Language | 20 | — | 0.05 | 0.169 | 222 |
| arena Back | 5 | 0.103 | 331.898 | 332.602 | 604 |
| arena open Search | 5 | 1.238 | 134.46 | 137.178 | 305 |
| arena type rookie | 5 | 8.192 | 15.009 | 16.343 | 393 |
| arena clear | 5 | 4.462 | 7.616 | 11.201 | 303 |
| arena dismiss | 5 | 0.314 | 2.647 | 3.217 | 603 |

## Reliability

An initial pilot incorrectly enabled Arena's environment flag in Argo and timed out on Composer. The [second series](../.local/matched/roundtrip-dszpn9ko/samples.jsonl) reached every target but the first paint on Back sometimes read model opacity 1 before the initial Core Animation transaction published. One trial also delivered that value to JS. [Publishing animations before sampling](../arena/standard/Transition.mm) fixed the reversal in all five subsequent trials. [Native trace](../.local/matched/roundtrip-1g5ji7w6/transition-1.json) and its four siblings include intermediate RNSScreen opacity samples, readbacks of the JS Animated compatibility values, and AppKit draws. [Checks](progress.py) compare every native value to the JS readback, assert monotone endpoints and intermediate values, and verify that only the returning screen emits progress on pop. The host chooses the 320 ms duration. No iOS rendering parity, OS keyboard or native Animated driver claim follows.
