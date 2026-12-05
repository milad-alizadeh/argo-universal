---
status: proposed
---

# The Engine lends Simulators from a pool and takes them back

Proposed, pending Milad's approval. Revised 2026-12-05 (**Proposed**, pending Milad's approval): boots are staggered and gated, the default spare is one shut-down device, and leased devices are capped per Mac (see Load). Amends [ADR-0070](0070-the-simulator-streams-through-idb-companion.md) (Ownership) and builds on [ADR-0063](0063-a-checkout-runs-its-app-from-checked-in-run-configurations.md) (a Run belongs to a Checkout).

On 2026-12-04 this Mac held 97 Simulator devices (308 GB). 78 of them (281 GB) were made by agent Sessions with `xcrun simctl create` for one QA pass, a repro or evidence, and never deleted: about 3.6 GB each. The Engine only listed devices and remembered which Checkout last opened an app on one; nothing lent a device, took it back or deleted one. Native Lane (arena-mobile's tool) already does this with a lease per worktree and a warm pool, and this decision copies its model.

## Decision

- **The Engine owns a Simulator Pool.** Its devices are ones the Engine created, named `Argo Pool <n>` and listed in a registry under the Server's home (`simulator-pool/pool.json`). A device is the pool's only if the registry lists it; the name only tells a person what it is.
- **A Checkout leases one device.** A lease belongs to a Checkout, as a Run does (ADR-0063): Sessions on the main checkout share it, and a Session in its own worktree has its own. When a Checkout opens the Simulator without naming a device and without a device it already showed, the Engine leases one: a free booted pool device of the pool's type and runtime first, then a free shut-down one, and it creates a device only when there is none. It never lends a device another Checkout leases, a device the person made or booted, or a stock device. A device a person names in the App opens as before, unless another Checkout leases it, and is not leased. `simulator.lease` boots the device before it returns its UDID.
- **The pool's type and runtime** are the newest installed iOS runtime and its newest `iPhone <n> Pro` (or newest iPhone). A free pool device of another type or runtime, such as after an Xcode update, is deleted.
- **A lease ends** when the Session that owns the Checkout is archived or its Checkout is removed, when the Checkout's app Run is stopped, or after two hours in which the Checkout's Simulator is not starting, live or reconnecting and the Checkout has not asked for its device again. Ending a lease closes the Checkout's link, ends and uninstalls every app a person or Agent installed on the device, and returns it to the pool booted. Data outside those apps, such as photos or settings, stays; a device shut down when its lease ends is erased instead. Restarting a Run does not end the lease; stopping it does. `simctl erase` is not used: it needs the device shut down and makes the next lease a cold boot.
- **Spares.** *(Proposed change.)* The pool keeps 1 free device, shut down, and at most 2 free in all; the Engine deletes free devices beyond that, and creates a spare only once the pool has lent a device since the Server started. A shut-down spare costs disk, not CPU or memory; the cost is that the next lease boots it cold. A free device is shut down, including one a lease just returned. `ARGO_SIMULATOR_SPARES` changes the number of spares, and `ARGO_SIMULATOR_SPARE_STATE=booted` keeps them booted instead (as this ADR first did, with 2 booted spares): booted spares are booted only under the Load rules below, and after an hour with no lease they are shut down.
- **Sweeps.** 30 seconds after the Server starts, then every 5 minutes, the Engine ends idle leases, forgets registry entries whose device is gone, and applies the plan above. The same sweep deletes a shut-down device named `Argo …` that the registry does not list and that has not been used for 24 hours: those are the devices Sessions made by hand before this decision. It never deletes a booted device or one with any other name.
- **Agents never create Simulators.** A new Operation, `simulator.lease` (tier `act`, allowed for Agents), returns the UDID of the Checkout's leased device without opening the viewer, for `simctl`, `xcodebuild` and recordings; each call counts as use. `simulator.play` with no device named leases one too. An Argo instruction, **Simulators**, tells every Agent to lease and never to create, clone or delete a device, and no agent doc tells it to run `simctl create`.

## Load (proposed)

On 2026-12-05 one lease on the Mac mini booted three pool devices at once (the lease and two warm spares) and the 1-minute load average reached 519–916; the MacBook did the same at about 130. Agents stalled. Each `simctl boot` starts a full iOS runtime, so booting is the cost, and the pool started them all together.

- **One boot at a time.** The pool's boot waits until the device has finished booting (`simctl bootstatus`, with a 5-minute limit) before the next boot starts. Every change already runs one at a time, so a lease, which boots its device before `simulator.lease` returns, and a spare never overlap.
- **The Mac settles between boots.** A device that has finished booting keeps the Mac busy for about a minute with its own start-up work: on 2026-12-05 two fresh devices booted one after the other still took the 1-minute load average from 19 to 263. So the next boot, a lease's or a spare's, waits until the load average and free memory are within the limits again, for at most 90 seconds after the last boot. The first boot goes ahead whatever the load.
- **A lease goes first.** A lease boots its device whatever the load. While a lease is being lent or waits, no spare boots; one already booting finishes first.
- **Spares boot only when the Mac is quiet.** A booted spare is not booted while the 1-minute load average is above 30 (`ARGO_SIMULATOR_LOAD_LIMIT`) or free memory is below 25%. Free memory is the percentage `memory_pressure` reports, which counts cached pages as free like Activity Monitor. A skipped spare is retried on the next sweep or lease. Shut-down spares are only created, so they are never held back.
- **A cap per Mac.** At most 2 Simulators are in use at once (`ARGO_SIMULATOR_MAX_LEASED`): the leases, and every booted Simulator on the Mac, whether this Server, another Server, Native Lane or a person booted it. A lease that would boot a device while the Mac is at the cap makes and boots nothing: it waits, outside the pool's queue so that a lease can end, looks again every 5 seconds, and after 2 minutes is refused with the message `This Mac already has 2 of 2 Simulators in use, booted or leased…`. A Checkout that already holds a device, and one that is lent a device already booted, are not held back by Simulators booted elsewhere. A spare is not booted once the Mac is at the cap either. Arena's Native Lane is not changed.
- **A Server of its own keeps no spares.** A Server whose `ARGO_HOME` is not the default, and any test, makes no spare and keeps no free device unless `ARGO_SIMULATOR_SPARES` is set: a throwaway Server beside the Mac's own would otherwise make and boot a pool of its own. On 2026-12-05 one such Server on the Mac mini booted its lease and two spares next to the live Server's pool, and the load passed 800.
- **A Server that closes leaves nothing spare booted.** When a Server exits, the pool shuts down the free devices it booted. Leased devices keep running for their Checkouts.
- **A dead Server's devices are shut down.** Each Server lists itself, with its registry's path, in a folder under the Mac's temporary directory (`argo-simulator-pools/<pid>.json`) once it makes its first device. A sweep reads the entries whose process is gone and shuts down each booted device their registries list, except this Server's own, then forgets them. Devices a crash left booted, leased ones included, therefore do not outlive the Servers that booted them. They are shut down, not deleted: the dead Server's registry may still be used.

## What changes in ADR-0070

ADR-0070 says the Server never touches a device it did not open for the Checkout. That still holds for every device outside the pool. Pool devices are the Server's own: it creates, boots, shuts down, clears and deletes them. Shutting a device down is still never a Run's Stop, but stopping the app Run now ends the lease, which clears the device for the next Checkout and leaves it booted.

## Considered Options

- **Keep 2 booted spares and only stagger them.** Rejected: even one at a time, two idle booted devices cost memory and a boot for a lease that may not come.
- **Gate the lease itself on load.** Rejected: an Agent or person is waiting on it; refusing or delaying it under load would stall the work the gate protects. Only spares, which nobody waits on, are gated.

- **A lease per Session.** Rejected: Runs and the Simulator's state already belong to the Checkout, and Sessions on the main checkout share its Run and its device.
- **`simctl erase` on release.** Rejected: it needs a shut-down device, so every release costs a cold boot. Uninstalling the user apps leaves a clean device that is still warm.
- **Telling devices apart by name alone.** Rejected: a person can rename a device or make one called `Argo Pool 1`. The registry decides; the name only serves the one-time legacy sweep, which is guarded by state and age.
- **Native Lane itself.** Rejected: it is arena-mobile's tool with its own daemon and registry, and the Engine already owns this Mac's Simulators (ADR-0070).

## Consequences

- Opening the Simulator with nothing named now shows a pool device rather than the first booted iPhone. A person who wants their own device picks it in the device list, as before.
- The first lease after a quiet period boots a device cold, which takes longer than lending a booted spare. That is the price of not loading the Mac with spares.
- A third Simulator that would boot while two are booted on the Mac waits, and is refused after 2 minutes, instead of slowing everything with another booted device. That includes devices a person or Native Lane booted; a person who needs more raises `ARGO_SIMULATOR_MAX_LEASED`.
- A Server's index entry lives in the temporary directory, which a reboot clears, as it does every booted Simulator.
- A device a Session made by hand and still has booted is left alone until it is shut down and a day old.
