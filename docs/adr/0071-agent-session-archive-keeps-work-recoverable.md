---
status: proposed
---

# Agent Session archive keeps work recoverable

Pending Milad's approval. This proposes an amendment to [ADR-0044](0044-argo-is-driven-through-one-operation-registry-and-the-argo-cli.md#archive-and-checkout-cleanup).

An Agent may archive an eligible Session without a Permission request. Undo restores the Session and its borrowers during the existing Undo window, while the Checkout and its files stay in place. After the window, cleanup may remove a recoverable Checkout. It keeps a Checkout with uncommitted work or uncertain recoverability and records a Feed Notice.

An authenticated App action can still approve removal of inspected work after Undo expires. Plugin archive keeps the rules in [ADR-0055](0055-plugins-prompt-and-archive-sessions-from-a-watch.md).
