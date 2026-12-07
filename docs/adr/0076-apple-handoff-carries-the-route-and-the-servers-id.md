---
status: proposed
---

# Apple Handoff carries the route and the Server's id

Proposed, pending Milad's approval (#3089).

Apple Handoff offers the place an App is showing to the person's other Apple Devices, so they can pick up there. A Screen link names a place by stable ids and never by an address of the App's routes, but it names only a few kinds of place. Apple Handoff has to work on every Screen.

## Decision

- **An Apple Handoff place is the shown route plus the real id of the Server it belongs to.** Every Screen hands off with no per-Screen work, because iOS, iPadOS and the desktop App run the same Expo Router routes, and a wide window only changes how a route is drawn (ADR-0068).
- **The Server travels as its id, never as a route's Server handle.** A Session route's `server` param (ADR-0073) is the App's local handle, which means something else on another Device. The sender takes it out, and the receiver looks at the Server by its id and puts its own handle back.
- **A few routes are never handed off:** Pairing, the `/open` link route, pushed in-memory Screens (the Screen underneath goes instead), the dev routes and not-found. A handed-off place only navigates, as a Screen link does: it never pairs, prompts, grants access or runs an Operation.
- **Screen links stay as they are.** Agents, notifications, the CLI and `app.open` keep using them, because a link handed out today has to keep working after routes are renamed.
- **Apple Handoff uses Argo's own activity type, not Expo Router's.** `expo-router/head` hands off an `https://` page on a public domain that hosts Apple's association file. Argo's web App is served by the local Server and has no such domain.

## Considered Options

- **Give every Screen its own Screen link.** Rejected: about thirty routes would each need a destination, and a new Screen would skip Apple Handoff until someone added one.
- **Hand off the nearest Screen link.** Rejected: most Settings pages would land on Settings, which isn't where the person left off.

## Consequences

- A place is only good for as long as both Devices run Apps with the same routes. A receiver that doesn't know the route opens that Server's Sessions instead.
- A route that must not travel has to be added to the excluded list. A test that walks the routes fails when a route is neither offered nor excluded.
