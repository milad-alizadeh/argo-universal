# A Checkout can run its Simulator on Peach

Proposed in the change that adds this record; not yet accepted.

ADR-0070 shows an iOS Simulator through idb_companion, and ADR-0074 lends those Simulators from a pool. Peach runs an iPhone in a browser on the Mac, opens an app from its Metro with no Xcode build, and is driven by a CLI. The owner asked for it as a second choice behind the same Simulator view and Operations.

## Decision

- **A Checkout has one Simulator Backend, Apple's or Peach.** It is Apple's until the person chooses in the Simulator's device menu. `simulator.useBackend` is person-only, so an Agent cannot move a Checkout. The choice is kept in the Server's home and survives a restart.
- **The rest is shared.** Each backend is a `Simulators` over its own devices, so the lease per Checkout, the person's and the Agent's hold on input, Play and the phases follow the same rules. `simulator.lease` also returns `peach`, the device's own id there and how to use it, since `simctl` does not know a Peach device.
- **One device at a time.** A change ends the lease on the old backend, and a boot still under way there gives its device back. Who holds input carries over.
- **The Server films Peach's page.** `peach open --print-url` prints a local link that runs the device in whatever browser opens it. The Server opens that link in a headless Chrome of its own, and a script in the page encodes the device's screen as the H264 that ADR-0070 streams. Every viewer plays it as it plays Apple's Simulator, a phone away from the Mac included.
- **Argo keeps a watched page awake.** Peach's page slows from 60 pictures a second to 15 a few seconds after the last input. While someone watches a screen that moves, the Server passes a pointer over the page's empty corner every three seconds, which the device never sees.
- **The browser belongs to the lease.** The Server starts it with the lease and ends it with the lease, in a temporary profile. It is driven over a pipe, so it opens no port, and it ends by itself when the Server dies; the next Server removes the profile it left. A device whose browser crashes ends its lease, and the person starts another.
- **Peach has its own cap.** ADR-0074's cap counts Apple Simulators booted on the Mac. Peach allows three devices of its own, with the pool's idle limits, and does not count against that cap. At the cap it takes back an unused lease as the pool does, or refuses at once rather than waiting for one. Argo opens and closes only the Peach devices it started.
- **Peach's documented CLI, and one thing that is not documented.** Argo runs the installed CLI, bundles none of Peach, turns cloud streaming off for its commands, and offers the choice only where the CLI is installed. Finding the screen in the page relies on how Peach marks its canvases, which its documentation does not promise.

## Consequences

- A Server killed while a device starts can leave one `peach open` process waiting, which Argo does not find again.
- Sessions that share a Checkout share the choice, as they share its lease: moving one to Peach closes the Apple device the other was showing.
- `peach-process.ts` starts the CLI and the browser, so it joins the Simulator modules that lint exempts from ADR-0016's child-process rule.
- Peach's licence allows internal use by the account's own members. Shipping this choice in a paid product, or to people outside the account, needs the vendor's written agreement first.
- Peach needs Chrome, or a Chrome for Testing that Playwright installed, on the Server Device.
- A Peach release that changes its page can stop the video. The CLI still opens the device then, and Argo reports that it found no screen.
- The first Play of an app takes minutes, because Peach compiles the app's native modules on this Mac; it keeps them for later.
- Peach 0.1.4451 cannot read this repository's own `app.config.ts`, so Play on Peach fails here until the vendor fixes it. The [benchmark](../research/peach-simulator-benchmark.md) records this, the speed and the memory.
- Only an app with a Metro opens on Peach. A Checkout with a standalone Apple build shows a Peach device with no app.

## Considered options

- **Embed Peach's hosted preview.** Rejected: it streams the app to the vendor's cloud and needs a separate agreement.
- **Peach's MCP server beside Argo's Operations.** Rejected: it would bypass the lease and the input holder.
- **Photograph the screen through the CLI.** Built first, then replaced: it gave about three pictures a second.
- **Film the browser that Peach opens by itself.** Rejected: every capture of it gave one unchanging picture, because it does not draw into its page.
- **Show Peach's page in a desktop pane.** Tried, then rejected: smooth, but the device's life followed a window, input went around the lease's holder, and a phone had nothing to show.
