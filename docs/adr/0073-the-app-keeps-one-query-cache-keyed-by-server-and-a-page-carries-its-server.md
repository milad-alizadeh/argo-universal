---
status: proposed
---

# The App keeps one query cache keyed by Server, and a page carries its Server

Proposed, pending Milad's approval (#2967).

An App stays connected to every paired Server at once, and Sessions from any Server open without remounting the App. Today each Server gets its own QueryClient, and the App keys its whole tree on the looked-at Server, so a switch remounts every screen. A Session route also carries no Server, so its id and its Server change apart and the Session briefly shows an error.

## Decision

- **One QueryClient for the App.** Every query key starts with its Server. tRPC keys use tRPC's documented `keyPrefix` with the Server's id. Hand-written keys go through `serverKey(serverId, ...)`. Device-only keys, such as `voice-devices`, stay unscoped. Each Server keeps its own persister through `setQueryDefaults` on its key prefix.
- **One seam, `ServerScope`, gives a subtree its Server.** It provides that Server's tRPC client, Connection and URLs. It holds no QueryClient and no React key. It wraps the root for the looked-at Server, each Session page for its route's Server, and each Server's Sessions list.
- **A route names a Session by its Server and its id.** `sessionHref(id, serverId)` adds a `server` search param holding the App's local Server handle, which is known at cold start.
- **The looked-at Server only chooses what the Frame draws.** Notifications, foreground signals and `app.open` run for every Server.

## Considered Options

- **One QueryClient per Server, held in a registry.** Rejected. TanStack Query's `useQuery` and `useMutation` bind their observer to the first client they see, so changing a page's client needs a remount, which is the problem this ADR removes. A registry of clients is also a custom cache around TanStack Query, where one client with scoped keys is the documented way.
- **Keep the keyed remount.** Rejected: every Server switch reloads every screen and drops a retained Session.
