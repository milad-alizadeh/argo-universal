---
status: proposed
---

# The Engine lends Simulators from a pool and takes them back

Proposed, pending Milad's approval. Amends [ADR-0070](0070-the-simulator-streams-through-idb-companion.md) (Ownership) and builds on [ADR-0063](0063-a-checkout-runs-its-app-from-checked-in-run-configurations.md) (a Run belongs to a Checkout).

On 2026-12-04 this Mac held 97 Simulator devices (308 GB). 78 of them (281 GB) were made by agent Sessions with `xcrun simctl create` for one QA pass, a repro or evidence, and never deleted: about 3.6 GB each. The Engine only listed devices and remembered which Checkout last opened an app on one; nothing lent a device, took it back or deleted one. Native Lane (arena-mobile's tool) already does this with a lease per worktree and a warm pool, and this decision copies its model.

## Decision

- **The Engine owns a Simulator Pool.** Its devices are ones the Engine created, named `Argo Pool <n>` and listed in a registry under the Server's home (`simulator-pool/pool.json`). A device is the pool's only if the registry lists it; the name only tells a person what it is.
- **A Checkout leases one device.** A lease belongs to a Checkout, as a Run does (ADR-0063): Sessions on the main checkout share it, and a Session in its own worktree has its own. When a Checkout opens the Simulator without naming a device and without a device it already showed, the Engine leases one: a free booted pool device of the pool's type and runtime first, then a free shut-down one, and it creates a device only when there is none. It never lends a device another Checkout leases, a device the person made or booted, or a stock device. A device a person names in the App opens as before, unless another Checkout leases it, and is not leased. `simulator.lease` boots the device before it returns its UDID.
- **The pool's type and runtime** are the newest installed iOS runtime and its newest `iPhone <n> Pro` (or newest iPhone). A free pool device of another type or runtime, such as after an Xcode update, is deleted.
- **A lease ends** when the Session that owns the Checkout is archived or its Checkout is removed, when the Checkout's app Run is stopped, or after two hours in which the Checkout's Simulator is not starting, live or reconnecting and the Checkout has not asked for its device again. Ending a lease closes the Checkout's link, ends and uninstalls every app a person or Agent installed on the device, and returns it to the pool booted. Data outside those apps, such as photos or settings, stays; a device shut down when its lease ends is erased instead. Restarting a Run does not end the lease; stopping it does. `simctl erase` is not used: it needs the device shut down and makes the next lease a cold boot.
- **Warm spares.** The pool keeps 2 free devices booted and at most 3 free in all; the Engine deletes free devices beyond that, shuts the rest down, and creates a spare only once the pool has lent a device since the Server started. After an hour with no lease, the free devices are shut down. `ARGO_SIMULATOR_SPARES` changes the number of spares.
- **Sweeps.** 30 seconds after the Server starts, then every 5 minutes, the Engine ends idle leases, forgets registry entries whose device is gone, and applies the plan above. The same sweep deletes a shut-down device named `Argo …` that the registry does not list and that has not been used for 24 hours: those are the devices Sessions made by hand before this decision. It never deletes a booted device or one with any other name.
- **Agents never create Simulators.** A new Operation, `simulator.lease` (tier `act`, allowed for Agents), returns the UDID of the Checkout's leased device without opening the viewer, for `simctl`, `xcodebuild` and recordings; each call counts as use. `simulator.play` with no device named leases one too. An Argo instruction, **Simulators**, tells every Agent to lease and never to create, clone or delete a device, and no agent doc tells it to run `simctl create`.

## What changes in ADR-0070

ADR-0070 says the Server never touches a device it did not open for the Checkout. That still holds for every device outside the pool. Pool devices are the Server's own: it creates, boots, shuts down, clears and deletes them. Shutting a device down is still never a Run's Stop, but stopping the app Run now ends the lease, which clears the device for the next Checkout and leaves it booted.

## Considered Options

- **A lease per Session.** Rejected: Runs and the Simulator's state already belong to the Checkout, and Sessions on the main checkout share its Run and its device.
- **`simctl erase` on release.** Rejected: it needs a shut-down device, so every release costs a cold boot. Uninstalling the user apps leaves a clean device that is still warm.
- **Telling devices apart by name alone.** Rejected: a person can rename a device or make one called `Argo Pool 1`. The registry decides; the name only serves the one-time legacy sweep, which is guarded by state and age.
- **Native Lane itself.** Rejected: it is arena-mobile's tool with its own daemon and registry, and the Engine already owns this Mac's Simulators (ADR-0070).

## Consequences

- Opening the Simulator with nothing named now shows a pool device rather than the first booted iPhone. A person who wants their own device picks it in the device list, as before.
- Two booted spares cost memory while the pool is in use; they are shut down after an hour without a lease.
- A device a Session made by hand and still has booted is left alone until it is shut down and a day old.
- **Proposed:** every Session that runs in Argo uses the pool for any Project, even when the repository has its own device tooling. The Argo instruction Simulators says so and overrides repository skills, scripts and tools that boot, create or pool Simulators, such as arena-mobile's Native Lane and `lane up`; those are for Agents running outside Argo. Sessions in arena-mobile followed its native-lane skill, booted their own devices and warm spares, and drove load to 150–400.
