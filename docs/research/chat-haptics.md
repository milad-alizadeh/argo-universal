# Haptics in a chat Feed and on the Composer

Researched 2026-12-12. Question: where do haptics belong in a Session's Feed and on the Composer's buttons, judging by the ChatGPT, Grok and Claude phone apps and the platform guidelines? The last section says what Argo plays.

"Secondary" marks a claim backed only by press or community posts. "Unconfirmed" means no source was found.

## Sources

- **Apple**: [HIG, Playing haptics](https://developer.apple.com/design/human-interface-guidelines/playing-haptics).
- **Android**: [Haptics design principles](https://developer.android.com/develop/ui/views/haptics/haptics-principles).
- **OpenAI**: [Haptic feedback in the ChatGPT Android app](https://help.openai.com/en/articles/8144762-haptic-feedback-in-the-chatgpt-android-app).
- **Desktop bundles on this Mac**: byte searches of `/Applications/ChatGPT.app` and `/Applications/Claude.app` `app.asar` found no haptic triggers; Claude's names only a `Haptics` icon. Desktop apps play no haptics, so the phone apps are the evidence.
- **Argo**: `docs/research/conversation-call-feedback.md`, which set the Conversation's haptics.

## What the apps do

None of the three vendors documents which events play a haptic. Per-event behaviour below is observed, not specified.

| Moment | ChatGPT | Grok | Claude |
|---|---|---|---|
| Send | Unconfirmed | Unconfirmed | Unconfirmed |
| Reply streaming | Vibrates for the whole reply, from first word to last ([Wccftech](https://wccftech.com/how-to/disable-annoying-haptic-feedback-vibrations-in-chatgpt-for-iphone-tutorial/), [Inverse](https://inverse.com/tech/chatgpt-official-iphone-app-first-impressions), secondary, 2023). Rhythm unconfirmed | Unconfirmed | Unconfirmed |
| Reply finished | No separate haptic reported | Unconfirmed | Unconfirmed |
| Buttons (attach, mic, stop, copy) | Unconfirmed | Unconfirmed | Haptics on navigation gestures ([TestingCatalog](https://testingcatalog.com/claude-ai-mobile-update-brings-smoother-navigation-haptic-feedback-and-more), secondary) |
| Failed send | Unconfirmed | Unconfirmed | Unconfirmed |
| Off switch | Settings → General → Haptic feedback; Android 12+ only (official) | "Haptics settings" ([iClarified](https://www.iclarified.com/96086/grok-ai-app-for-iphone-updated-with-pdf-support-haptics-settings-more), secondary) | A haptic feedback setting (TestingCatalog, secondary) |

ChatGPT's streaming buzz is the one distinctive pattern, and the 2023 coverage calls it annoying and explains how to turn it off. All three apps give an off switch.

## Platform rules

- **Apple**: use each system haptic for its documented meaning. An impact is a physical event such as a press; a notification reports a task's outcome as success, warning or error; a selection is a value changing. Match the haptic to what is seen. Avoid overuse. "Long-running haptics in an app can dilute the meaning of the feedback and distract people." Standard controls (menus, pickers, switches, context menus) already play their own.
- **Android**: less is more, or people turn haptics off altogether. Use `HapticFeedbackConstants` (Expo's `AndroidHaptics`), not the vibrator. Give the same effect to similar actions, and make an important action, such as submitting, stronger than a frequent one.

## What Argo plays

From the rules above, not copied from any one app. The table lives in `packages/client/src/lib/product/haptics/session-haptics.ts` and plays through `@repo/kit/haptics`, as the Conversation's does.

| Moment | iOS | Android | Why |
|---|---|---|---|
| Send or Queue, when it sends | light impact | `confirm` | A press that submits. A disabled or busy Send plays nothing |
| Stop | medium impact | `confirm` | A press that ends work, like a Conversation's End |
| Turn ends normally | success | `confirm` | The outcome of the work the person started |
| Turn ends at a limit or refused | warning | `reject` | Ended, but not with the answer |
| Turn fails, or needs sign-in | error | `reject` | Failed |
| Turn cancelled | none | none | The person pressed Stop and felt it then |

- **No streaming haptic.** A Turn runs for minutes with tool calls, so ChatGPT's buzz would be the long-running haptic Apple warns against.
- **No haptic when a reply starts.** Send already answered the press, and the reply's first words can come many seconds later.
- **A Turn ending plays only when the person watched it run**: the Session's page is focused and the App is in front. Endings already in the Feed when it opens, older pages, and Turns that end while the App is away play nothing.
- **Attach, the Composer actions sheet and the configuration pills play nothing of their own.** They open system menus and sheets, which play the platform's.
- **The Conversation buttons keep their haptics** (start, mute, unmute, End), from `conversation-call-feedback.md`.
- **Off switch.** Argo has none yet; the system setting (Settings → Sounds & Haptics → System Haptics on iOS) turns them off. Every vendor and Apple suggest one, so it is the next step if these feel like too much.
