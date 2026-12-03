# Conversation Live Activity with a mute button: options

Paper page: "Conversation Live Activity · mute · options" in the Argo file.

- `A · Composer controls@2x.png`: the Composer's two circles carried over, mic beside End, in one 84 pt row. The island shows the waveform and the mic.
- `B · Labelled buttons@2x.png`: two wide buttons with words, Mute or Unmute and End, under the Session's title. The island shows the mic only while it is muted.
- `C · One toggle@2x.png`: the mic is the one large control on the leading side and End is a word. The island shows a single mic glyph.

States, in order: Live, Muted. Rows, in order: Compact, Minimal, Expanded, Lock Screen light, Lock Screen dark. No timer.

Icons are SF Symbols traced with `tools/sf-symbols/sf-symbol-svg.swift`: `waveform`, `mic.fill`, `mic.slash.fill`, `xmark`. The waveform takes `--color-speech`, a muted mic takes `--color-danger`.

## References looked at

- Apple HIG, Live Activities: https://developer.apple.com/design/human-interface-guidelines/live-activities. The sizes used here: compact 52 by 37, expanded and Lock Screen 371 wide and 84 to 160 tall, 14 pt margins. "Prefer limiting it to a single element" for interactivity; buttons suit apps that "access the microphone".
- ChatGPT, expanded island (2026): https://thurrott-assets.nyc3.digitaloceanspaces.com/web/wp-content/uploads/sites/2/2026/07/ChatGPT-Voice-Live-activity-iOS-1024x576.jpg. An orb, a timer over the name, then two grey circles: mic and X.
- ChatGPT, compact island: https://images.macrumors.com/article-new/2024/06/chatgpt-iphone-dynamic-island.jpg. Logo leading, mic trailing.
- ChatGPT, Lock Screen: https://images.macrumors.com/article-new/2024/06/chatgpt-background-iphone-lock.jpg. Black banner, "ChatGPT · 6:41" over "Speaking", a three-bar glyph trailing, no buttons.
- Phone, incoming call in the island: https://maketecheasier.com/wp-content/uploads/2025/07/using-dynamic-island-iphone-answer-hang-up.png. Avatar and name leading, two filled circles trailing.
- Phone, ongoing call compact: https://techwiser.com/wp-content/uploads/2022/09/Phone-Calls-on-Dynamic-Island.jpg. Green phone and timer leading, a live green waveform trailing.
- Voice Memos, expanded: https://techwiser.com/wp-content/uploads/2022/09/Recording-Lectures-Taking-Notes-2.jpg. A red waveform, the time, and one stop button.

Not reached: Mobbin needs a sign-in, Dribbble blocked the fetch, and Apple's HIG artwork would not download; the HIG text is in `.agents/skills/apple-design/references/hig/live-activities.md`.
