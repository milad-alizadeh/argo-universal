# Why the iPhone App loses its Server away from home, and how it should work

Researched 2026-12-03 from this repo's code at `9859d3106`, a read-only look at the Server Device, and Tailscale and Apple documentation. Nothing was run on a phone. Confirmed means read in code or observed on the Mac; inferred means reasoned from a source and not measured.

Short answer: the App is built to reach a Server over a tailnet, but nothing on the Mac gives it a tailnet address to use. Tailscale is not installed on the Mac inspected, so its QR never carried a `100.x` address, and the phone keeps only the home LAN address. Behind that sits a second, unverified risk: iOS may block plain `ws://` to a bare `100.x` address even once the Mac has one.

## Root cause, ranked

### 1. The Server Device has no tailnet address to offer (confirmed on this Mac)

- The Server puts into the pairing QR one address per network interface, read at the moment the QR is shown: `interfaceAddresses()` takes the first non-internal IPv4 of every interface (`packages/engine/src/network-access/advertiser.ts:9-14`), `listeningAddresses()` ranks home networks first and keeps the rest (`packages/engine/src/network-access/listening-addresses.ts:22-24`), and the pairing router turns each into `http://host:port` in `urls` (`packages/engine/src/pairing/router.ts:42`). A tailnet address appears only if a Tailscale interface with an IPv4 `100.x` address is up at that moment.
- The phone keeps every URL the QR carried: the first that answered becomes the address, the rest become `otherAddresses` (`packages/client/src/features/servers/pairing/pair-with-invite.ts:78-92`, `packages/client/src/features/servers/known-servers.ts:78-88`).
- Live check, this Mac, 2026-12-03:
  - No Tailscale app in `/Applications` or `~/Applications`, no `tailscale` or `tailscaled` on PATH or in a process list, no `/var/run/tailscaled.socket`, no `/Library/Tailscale`, no Tailscale system extension and no VPN configuration in `scutil --nc list`. `tailscale status` and `tailscale ip` could not run.
  - The only non-loopback IPv4 address is the Wi-Fi one, `192.168.68.x`. There is no `100.x` address on any interface. Five `utun` interfaces exist but none has an IPv4 address.
  - A dev Server (`apps/server`) listens on `*:7337`, so Local network access is on. `curl` to that address on port 7337 connects and gets an empty reply, which is what a non-channel request gets. So the Server answers on the LAN address and would answer on any other local address.
  - The macOS application firewall is off, with stealth mode off. It does not block inbound connections.
- Result: a phone paired on home Wi-Fi holds one address, `192.168.68.x:7337`. On cellular that address is not routable. Tailscale on the phone does not help, because the Server Device is not on the tailnet.
- Caveat: this is the Mac the research ran on. If the Server that Milad's phone pairs with runs on another Mac, the live facts do not apply to it, and cause 2 remains the live risk. The Argo desktop app was not running here, only the dev Server.

### 2. Plain `ws://` to a bare `100.x` address may be blocked by iOS (inferred, unverified on a device)

- Every paired channel opens `ws://host:port/channel` (`packages/client/src/features/connection/api/channel/web-socket-carrier.ts:23`). On iOS the socket is `URLSessionWebSocketTask` (`apps/universal-app/modules/argo-channel/ios/ChannelSocket.swift:3-26`), so App Transport Security (ATS) polices it.
- `app.json` sets `NSAllowsLocalNetworking` and a `ts.net` exception (`apps/universal-app/app.json:16-24`). There is no exception for `100.64.0.0/10`.
- Apple: in iOS 17 and later, ATS "no longer allows connections to IP addresses by default", and `NSExceptionDomains` accepts a single IP or a CIDR range from iOS 17. [NSAllowsLocalNetworking](https://developer.apple.com/documentation/bundleresources/information-property-list/nsapptransportsecurity/nsallowslocalnetworking), [NSExceptionDomains](https://developer.apple.com/documentation/bundleresources/information-property-list/nsapptransportsecurity/nsexceptiondomains). Apple also says an exception for a DNS name does not apply when the app connects by IP address, so the `ts.net` exception does not cover a `100.x` address.
- Apple defines a local network as one on a broadcast-capable interface, "Wi-Fi and Ethernet, but not cellular (WWAN) or VPN". [TN3179](https://developer.apple.com/documentation/technotes/tn3179-understanding-local-network-privacy). A tailnet address lives on a VPN `utun` interface, so it is probably not "local" and `NSAllowsLocalNetworking` probably does not cover it. Apple's pages do not mention `100.64.0.0/10` or Tailscale, so this is a reading, not a quote.
- The repo already flags this: `docs/agents/remote-testing.md` says a bare `100.x` "depends on `NSAllowsLocalNetworking` alone; whether iOS treats it as local networking needs a check on a device."
- Android is not affected: release builds declare `usesCleartextTraffic` (ADR-0045 amendment, and `ArgoChannelModule.kt:130`).
- Effect if true: once the Mac is on the tailnet and the QR carries `100.x`, the `100.x` attempt fails with an ATS error and the phone still cannot connect. A typed `<mac>.<tailnet>.ts.net:<port>` address is covered by the `ts.net` exception and should work.

### 3. The App does not retry when the network changes while it is open (confirmed in code, small effect)

- Reconnects back off from 0.5 s to a 30 s cap (`packages/client/src/features/connection/stores/connection.ts:15-21`). The state turns Offline after 10 s (`connection.ts:13`, `:72`).
- `Connection.foreground()` cuts the wait short when the App returns to the foreground (`connection.ts:37-38`, `:167-169`); `ForegroundSignal` calls it on `AppState` `active` (`apps/universal-app/src/app/_layout.tsx:143-152`). Nothing reacts to a network change while the App stays open: there is no NetInfo or `NWPathMonitor` use for the Connection, so a Wi-Fi to cellular switch waits for the next backoff step (up to 30 s) unless the owner taps Try again (`connection-banner.tsx:139-160`).
- Each attempt does re-open through `ChannelRoute`, which tries the last proven address, then all kept addresses together, then Bonjour results (`channel-route.ts:86-105`), with a 4 s connect timeout per address (`native-channel.ts:13`). So a stale address delays recovery a little; it does not cause the loss.

### Not the cause

- Server bind: the Server binds `0.0.0.0` when Local network access is on and `127.0.0.1` when it is off (`packages/engine/src/engine/network-listener.ts:3-4`, `:21-23`). `0.0.0.0` includes any Tailscale interface. The port is fixed: `ARGO_SERVER_PORT`, default `7337` (`apps/server/src/engine/main.ts:12-19`). A restart does not change it, so a kept address does not go stale on a port change.
- Host and Origin checks: none gate the channel. ADR-0045 deletes `Host` checking, and the Noise handshake with the Device Key is the only gate, whatever address the connection arrives on.
- Discovery: Bonjour works only on the local network (`packages/client/src/features/connection/discovery/resolve-server.ts:98-108`). Off it, it only times out (3 s), and `ChannelRoute` already tries kept addresses without waiting for it. ADR-0045's design is correct here.
- iOS Local Network permission: only gates the LAN and Bonjour. It is not involved over cellular.
- Background: the App declares only the `audio` background mode (`apps/universal-app/app.json:15`), so when the owner leaves it, iOS moves it to the background and then suspends it, and can reclaim it at any time ([Managing your app's life cycle](https://developer.apple.com/documentation/uikit/managing-your-app-s-life-cycle)). The channel is expected to drop then and to reopen on `active` through `ForegroundSignal`. That is the same at home and away, so it does not explain the symptom. Tailscale on iOS is a VPN that must already be up when the App dials; VPN On Demand keeps it up ([VPN On Demand](https://tailscale.com/kb/1291/ios-vpn-on-demand)).
- Sleep: on AC power this Mac does not sleep (`pmset`: `sleep 0`). On battery it sleeps after 1 minute (`sleep 1`). `womp 1` is set, but Tailscale traffic does not wake a Mac. If the laptop is unplugged at home, the Server goes away whatever else is right.

## What Milad should do now

Only steps that work with today's code.

1. On the Mac, install Tailscale and sign in to the same tailnet as the phone. Use the Standalone variant, which Tailscale recommends. Neither it nor the App Store variant runs before login (only `tailscaled` does), so log in to the Mac after any reboot. [macOS variants](https://tailscale.com/kb/1065/macos-variants).
2. In the Tailscale admin console, open Machines and choose Disable Key Expiry for the Mac. Keys expire after 180 days by default and an expired device stops connecting. [Key expiry](https://tailscale.com/kb/1028/key-expiry).
3. Read the Mac's MagicDNS name from the Tailscale menu or the admin console. It looks like `<mac>.<tailnet>.ts.net`; MagicDNS is on by default for tailnets created on or after 20 October 2022. [MagicDNS](https://tailscale.com/kb/1081/magicdns).
4. Keep the Mac plugged in and keep Settings, Local network access on.
5. On the phone, turn Tailscale on. In its settings, check VPN On Demand is not set to Never for cellular, because iOS then drops the VPN. [VPN On Demand](https://tailscale.com/kb/1291/ios-vpn-on-demand).
6. Unpair the Server on the phone, then pair again. Re-pairing with the QR now would add a `100.x` address but may hit cause 2. The route that should work today: on the Mac open Pair a Device, and on the phone choose type the code. Type the code and the address as `<mac>.<tailnet>.ts.net:7337`, using the port the sheet shows. The App accepts `host:port` or an `http://` link (`packages/client/src/features/servers/pairing/typed-address.ts:14-30`, hint at `packages/client/src/screens/settings/servers/add/pair-sheet-copy.ts:91`). The `ts.net` exception in `app.json` covers it.
7. Test: turn Wi-Fi off on the phone, force-quit the App, reopen. The Connection should come up on the `ts.net` address (`docs/agents/remote-testing.md`).

Limits to say plainly:

- A phone paired only by typed `ts.net` address keeps only that address. At home it connects through the tailnet, not the LAN, unless Bonjour finds the Server first. That works but is slower than the LAN. Pairing again from the QR on home Wi-Fi after step 1 would keep both, if cause 2 does not bite.
- Step 6 has not been run on a device. If it fails with a `-1022` ATS error in the device log, the `ts.net` exception is not applying and a code change is needed.
- If the Server runs on a different Mac, do steps 1 to 4 on that one.

## What Argo should change

Proposals only.

1. **Prove or fix ATS for bare `100.x` (S).** Test on a device whether `ws://100.x:7337` connects. If not, add `100.64.0.0/10` to `NSExceptionDomains` with `NSExceptionAllowsInsecureHTTPLoads` (iOS 17 and later accept CIDR ranges). Record the result in `docs/agents/remote-testing.md`. Files: `apps/universal-app/app.json`, `docs/agents/remote-testing.md`. A bare IP over `ws://` is already encrypted by the Noise channel (ADR-0045), so this adds no new exposure beyond what the `ts.net` exception already allows.
2. **Offer the MagicDNS name in the QR (M).** The Server only lists interface IPs. Read the local Tailscale status (or `100.x` interface plus `tailscale status --json`) and add `http://<mac>.<tailnet>.ts.net:<port>` to `urls`, ranked after the home address. The name is covered by the existing `ts.net` exception, so it sidesteps cause 2 and survives a tailnet IP change. M because the Engine must find the name on three Tailscale variants and ADR-0045 calls Tailscale optional, so it must be best effort. Files: `packages/engine/src/network-access/listening-addresses.ts`, `packages/engine/src/pairing/router.ts`, tests beside them. Does not contradict ADR-0045: it keeps Tailscale optional and does not make it a requirement.
3. **Tell the owner why it is unreachable (M).** The banner says only "Can't reach <Server>", and a Server row says "Not found on this network" (`server-rows.ts:33`). When the kept addresses hold no `100.x` or `ts.net` entry and the phone is on cellular, say the Server needs Tailscale and re-pairing. This is a visible new state, so it needs a Paper design first. Files: `packages/client/src/features/connection/components/connection-banner/`, `packages/client/src/screens/settings/servers/server-rows.ts`.
4. **Reconnect on a network change (S).** Foreground already retries (`_layout.tsx:143-152`). Add a connectivity signal beside it so a Wi-Fi to cellular switch retries at once instead of waiting up to 30 s. Use the conventional library, `@react-native-community/netinfo` (not installed today), not a custom monitor. Files: `apps/universal-app/src/app/_layout.tsx`, `apps/universal-app/package.json`.
5. **Refresh kept addresses after each connect (M).** Today the kept list is frozen at pairing. After a channel opens, the Server could send its current addresses (including a tailnet one that appeared later), and the App could merge them, so a phone paired before Tailscale was set up learns the tailnet address while on home Wi-Fi. This removes the need to re-pair. Do it as a tRPC query after the channel opens, not as a handshake field: ADR-0045 fixes the Noise handshake. M because it adds a query and a store update. Files: `packages/engine/src/pairing/`, `packages/client/src/features/servers/known-servers.ts`, `packages/client/src/features/servers/app-server.ts`.
6. **Say it in Settings (S).** The Local network access row could add that Tailscale on both Devices reaches the Server away from home. Copy only; check `no-invented-ui` rules before adding a visible element. Files: `packages/client/src/screens/settings/`.

Order: 1 and 2 first (1 decides whether a bare `100.x` works; 2 sidesteps that question), then 5, 4, 3, 6.

## Uncertainty

- Whether iOS blocks `ws://` to a bare `100.x` address. Unmeasured; needs one device test. `docs/agents/remote-testing.md` still lists a bare `100.x` as a route to try, so the two disagree until that test runs.
- Whether the Server for Milad's phone is the Mac that was inspected. Tailscale is absent on it.
- Whether the phone's Tailscale is signed in to the same tailnet, online, or has VPN On Demand set to Never. The phone cannot be inspected from the Mac, and with no Tailscale on the Mac there is no peer list to read.
- Step 6 of the Milad section has not been run on a device.

## Sources

- Tailscale, macOS variants: https://tailscale.com/kb/1065/macos-variants
- Tailscale, key expiry: https://tailscale.com/kb/1028/key-expiry
- Tailscale, MagicDNS: https://tailscale.com/kb/1081/magicdns
- Tailscale, VPN On Demand: https://tailscale.com/kb/1291/ios-vpn-on-demand
- Apple, NSAllowsLocalNetworking: https://developer.apple.com/documentation/bundleresources/information-property-list/nsapptransportsecurity/nsallowslocalnetworking
- Apple, NSExceptionDomains: https://developer.apple.com/documentation/bundleresources/information-property-list/nsapptransportsecurity/nsexceptiondomains
- Apple, Managing your app's life cycle: https://developer.apple.com/documentation/uikit/managing-your-app-s-life-cycle
- Apple, TN3179 Understanding local network privacy: https://developer.apple.com/documentation/technotes/tn3179-understanding-local-network-privacy
- This repo: ADR-0045 (`docs/adr/0045-pairing-gives-every-device-its-own-key.md`), `docs/agents/remote-testing.md`, `docs/research/expo-dev-server-connection.md`.
- Not fetched, so not cited: Tailscale's pages on "Use Tailscale DNS" and Serve (the iOS install page did not cover the DNS toggle), and Apple's WWDC20 local network session. Apple pages were read from their documentation JSON, because the HTML needs JavaScript.
