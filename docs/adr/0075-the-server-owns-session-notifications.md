---
status: proposed
---

# The Server owns Session notifications

Proposed, pending Milad's approval.

The Server that owns a Session decides which Session events qualify for notification. The same Server event drives the badge, the in-app indicator, and any system notification. The App consumes the Server's decisions and presents them on its Device.

The Session badge counts each Session that is Unread or has a pending Input request once. By default, a new Input request or a Turn ending that leaves the Session Unread can trigger a system notification.

The Sessions rail shows the total across Servers. Each Server tab shows a trailing attention dot when its own count is positive, even while another Server is selected. The dot is separate from connection status and has no number. See [the specification](https://github.com/milad-alizadeh/argo-universal/issues/2996) for the approved design and the two-Server acceptance checks.

The rules apply across platforms. Each platform uses its available delivery and badge surfaces, including closed-App badge updates where supported. A notification opens the Session on its own Server and shows that destination's unavailable state if it cannot load.

The Server shares the Session's read position across the owner's Apps. A delivery acknowledgement or dismissal leaves that position alone. An Input request continues to count until resolved. The Device displaying the affected Feed uses its in-app indicator and suppresses its own system alert. Each Device opts in to system notifications, and the Server respects that choice when the App is closed. The Session badge and in-app indicators remain available independently of system permission, subject to each platform's badge permissions.

See [Multi-device notification conventions](../research/universal-notification-conventions.md) for precedents and the trade-offs behind these decisions.

A self-hosted Server sends phone push directly to Expo using the paired Device's Expo push token. Argo configures APNs and FCM credentials in Expo. V1 uses Expo's token-only sending mode and keeps push tokens private. If the Server Device is off, no new notifications are sent.

Before dispatch, the Server cancels alerts for content already seen on any App or for Input requests already resolved. Starting a Conversation changes neither the badge nor Unread. A confirmed Read-out suppresses its completion alert on the Conversation Device.

On iPhone, a single paired Server can supply the closed-App icon count. With several Servers, the numeric icon badge is disabled and the App shows the aggregate from its Server scopes when it reopens. Android follows the launcher's supported badge behavior.

## Transition from the current App

- **#2991 (iPhone).** Keep the `expo-notifications` setup and the warm and cold notification tap handling. Use the setup for remote registration and delivery, and adapt taps to resolve the Server and Session from the push. Replace the prompt on first incoming alert with a deliberate permission flow. Retire the immediate local alert scheduled from the Server stream when remote presentation takes over, so one event has one system alert path on the phone.
- **#2982 (cross-Server desktop).** Keep listeners and attention scoped to each Server, the desktop presenter, and routing to the Session on the originating Server. Apply the new Server-owned eligibility and delivery rules to the presenter. See the proposed amendment to [ADR-0073](0073-the-app-keeps-one-query-cache-keyed-by-server-and-a-page-carries-its-server.md).
