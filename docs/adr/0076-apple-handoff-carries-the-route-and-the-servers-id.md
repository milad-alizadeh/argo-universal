---
status: proposed
---

# Apple Handoff carries the route and the Server's id

Proposed, pending Milad's approval (#3089).

Apple Handoff offers the place an App is showing to the person's other Apple Devices, so they can pick up there. A Screen link names a place by stable ids and never by an address of the App's routes, but it names only a few kinds of place. Apple Handoff has to work on every Screen.

## Decision

- **An Apple Handoff place is the shown route plus the id of the Server it belongs to.** Every Screen hands off with no per-Screen work, because iOS, iPadOS and the desktop App run the same Expo Router routes, and a wide window only changes how a route is drawn (ADR-0068).
- **The Server travels as its id, never as a route's Server handle.** A Session route's `server` param (ADR-0073) is the App's local handle, and the same Server has a different handle on each Device: the Mac's Own Server is a Paired Server on the phone. The sender takes the handle out. The receiver looks at the Server by its id and puts its own handle back. If the receiver doesn't hold that Server, it refuses the same way a Screen link for another Server is refused.
- **A few routes are never handed off:** Pairing, the `/open` link route, pushed in-memory Screens and sheets (the Screen underneath goes instead), a Plugin's sign-in page (opening it starts the Plugin), the dev routes and not-found. A handed-off place only navigates, as a Screen link does: it never pairs, prompts, grants access or runs an Operation.
- **Screen links stay as they are.** Agents, notifications, the CLI and `app.open` keep using them, because a link handed out today has to keep working after routes are renamed.
- **Apple Handoff uses Argo's own activity type, not Expo Router's.** `expo-router/head` hands off an `https://` page on a public domain that hosts Apple's association file. Argo's web App is served by the local Server and has no such domain. The place travels in the activity's user info, so no associated domains are needed.
- **Only signed Apple builds take part.** Apple continues an activity only between apps signed by the same team that declare its type. So Apple Handoff works in the signed iOS App and the signed desktop App, never in the development Electron, and never on Android or the web.
- **The desktop App states its team in its signature.** It is signed with the application-identifier and team-identifier entitlements, under a macOS provisioning profile embedded in the app. Without them macOS offered its activity under another identifier, which the iOS App never saw. The helpers carry neither.
- **Only the place travels.** Unsent Composer text, scroll position and open Sheets stay on the Device.

## Considered Options

- **Give every Screen its own Screen link.** Rejected: about thirty routes would each need a destination, and a new Screen would skip Apple Handoff until someone added one.
- **Hand off the nearest Screen link.** Rejected: most Settings pages would land on Settings, which isn't where the person left off.

## Consequences

- Building the desktop App needs a macOS development provisioning profile for the team that lists the building Mac and its certificate. The app runs only on the Macs the profile lists.
- A place is only good for as long as both Devices run Apps with the same routes. A receiver that doesn't know the route opens that Server's Sessions instead.
- A route that must not travel has to be added to the excluded list. A test that walks the routes fails when a route is neither offered nor excluded.
