# Viewed marks stay on the Device that made them

Proposed in the PR that adds this record; not yet accepted.

A Viewed mark in a Session's Changes list was kept only in the Session's memory on the Device, so closing the screen kept it but restarting the App dropped it. The mark has to survive a restart, and the question is which owner keeps it: the Server, which every Device shares, or the Device that made it.

## Decision

- **A Viewed mark is kept in this Device's local storage**, one entry per Session and comparison, the same way as the draft and the inspector width (`kept-viewed.ts`).
- **The Server stores nothing new.** Its contracts and engine do not change.
- **A mark does not sync between Devices.** Marking a file Viewed on a phone does not show it on the desktop. This is the cost, and it is accepted for now.
- **A mark clears when its file changes again**, as GitHub does, because the fingerprint of the file's change (`fingerprintOf`) no longer matches the stored one.

## Considered options

- **Store the marks on the Server, per Session.** Rejected for now: it would add a Server contract and a store for a small per-Device view state, and it would make every Viewed toggle a round trip. Revisit it if people need the marks to follow them between Devices.
