# Decide what proves the change

Before opening a PR, read the diff against its base and the Spec. Name what a
user or caller can observe changing. Apply every matching row. Keep one evidence
plan for the PR. Revisit the plan when an update changes the behavior or
invalidates a capture.

| Change | Required proof |
| --- | --- |
| Visible UI | Before and after screenshots of each visibly changed state on every affected platform: iOS, Android, desktop (Electron) and web (Storybook). |
| Animation, motion, or a multi-step flow | Before and after video of the same sequence on every affected platform. |
| Screen-reader names, roles, announcements, or focus | Before and after videos with actual TalkBack audio on Android and actual VoiceOver audio on iOS or macOS. On iOS, use a physical device when available. If only Simulator is available, attach paired accessibility-tree captures labeled **iOS Simulator substitute. Simulator cannot run VoiceOver.** List speech, focus traversal, and timing as unverified where relevant. |
| Bug fix | Reproduce the bug on the base build and show it gone on the new build with the same steps or inputs. Name the regression test that failed first and show the failing and passing results. If the test or reproduction is missing, report the gap. |

A change that matches several rows gets the proof for all of them, and the proof
leads the PR body.

Use the same fixture, locale, state, and actions for both sides. Record each
tested revision and platform. For speech changes, play the clips back and confirm
that the listener can hear the difference. If two stills look the same, drop that
pair and use the row that shows the change. Apply the visible UI row to any other
state that visibly changes.

For a change with nothing to see or hear, no device evidence is needed, as long
as the PR says why and names the verification that does apply. If a required
capture is blocked, state what is missing, why, and what would complete it.

## Format

- Phone screenshots go in at half size, never full width: `<img width="300" src="…">`. Desktop screenshots go in around 600: `<img width="600" src="…">`.
- Put before and after side by side in a table, one row per changed state, before on the left.
- Embed a video by putting its bare `user-attachments` URL on its own line. Never wrap it in a link.
- Attach every video as a small H.264 MP4, never WebM, which iPhones cannot play. [Screen recordings for a PR](storybook.md#screen-recordings-for-a-pr) says how to make one.
- Remove evidence that proves nothing: an identical pair, a loading spinner, a shot of the wrong state.

## Done

Done when every matching row has its decisive before and after result or an
explicit gap. Lead the PR body with the evidence. Put the result beside each
artifact and give clip timestamps where needed. Put the most direct proof first,
followed by supporting context. Upload with `gh pr create --attach` or
`gh pr edit --attach`; never commit evidence. How to capture each artifact is in
[Storybook](storybook.md#screenshots-for-a-pr).
