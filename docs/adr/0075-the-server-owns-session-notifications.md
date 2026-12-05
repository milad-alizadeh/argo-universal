---
status: proposed
---

# The Server owns Session notifications

Proposed, pending Milad's approval.

The Server that owns a Session decides which Session events qualify for notification. The same Server event drives the badge, the in-app indicator, and any system notification. The App consumes the Server's decisions and presents them on its Device.

Badge numbers must be able to update while the App is closed. The count, delivery mechanism, and platform behavior are open design decisions.
