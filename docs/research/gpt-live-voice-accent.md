# GPT-Live voice accent: why Argo's Conversation sounds American, and how to get a British voice

Researched 2026-12-01 for [#2801](https://github.com/milad-alizadeh/argo-universal/issues/2801). Research only. No live call was made, nothing was built, and no phone was used.

The observation: in an Argo Conversation, every voice Milad picks sounds alike and sounds American. He speaks British English and expects a British accent, as he hears in the ChatGPT app.

**Evidence** marks a claim backed by a quoted source, Argo's code, or Milad's stored settings. **Inference** marks my reasoning from that evidence. **Unverified** marks claims that need a live call to settle.

## Sources

- **OpenAI developer docs**, fetched as raw Markdown on 2026-12-01:
  - [GPT-Live conversations](https://developers.openai.com/api/docs/guides/live-conversations.md) (session fields, voice table)
  - [Prompting GPT-Live](https://developers.openai.com/api/docs/guides/live-prompting.md)
  - [Custom voices](https://developers.openai.com/api/docs/guides/custom-voices.md)
  - [Realtime models prompting guide](https://developers.openai.com/api/docs/guides/realtime-models-prompting.md)
  - [Prompting multilingual voice agents](https://developers.openai.com/blog/prompting-multilingual-voice-agents). A subagent read this blog; I did not re-fetch it.
- **OpenAI help centre**:
  - [Voice Mode FAQ](https://help.openai.com/en/articles/8400625-voice-mode-faq), fetched as HTML on 2026-12-01.
  - [ChatGPT release notes](https://help.openai.com/en/articles/6825453-chatgpt-release-notes), the 15 October 2026 entry. A subagent read it; I did not re-fetch it.
- **Codex**:
  - `openai/codex` `codex-rs/protocol/src/protocol.rs` on `main`: `RealtimeVoice` and `RealtimeVoicesList::builtin()`.
  - The Codex binary bundled in ChatGPT.app 26.1120.50957 (`Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex`), searched with `strings`.
- **Argo**: these files, at commit `6cc21c274`:
  - `packages/engine/src/conversation/gpt-live/gpt-live-requests.ts`, `gpt-live-instructions.ts`, `gpt-live-voices.ts`, `gpt-live-provider.ts`
  - `packages/engine/src/conversation/voice-choice-rules.ts`, `custom-voices.ts`, `voice-previews.ts`
  - `packages/client/src/screens/settings/conversation/*`
  - `docs/research/voice-mode.md` §13
- **Milad's Server settings**: the `server_settings` row in `~/.argo/argo.db`, read only.

## Summary

1. **Argo already uses GPT-Live.** It reaches it through ChatGPT's Codex route, not the public API. The route accepts only ChatGPT's own voices: nine English voices plus fourteen language voices. OpenAI describes none of the nine English voices as British. They differ by personality ("Savvy and relaxed"), not by accent. (Evidence)
2. **The public GPT-Live API has British voices.** It lists `halo` (feminine) and `vesper` (masculine) as "Regional influence: British". Neither is in Codex's or Argo's voice list. (Evidence)
3. **There is no accent, language or locale field** in a GPT-Live session. The documented accent control is the instructions: "Speak British English". (Evidence)
4. **Argo sends no accent or language words.** Milad's stored voice is `sol`, with no custom voice. His instructions and opening note never mention accent or language. With no accent instruction, the voice speaks in its built-in General American style. (Evidence for what is sent; inference for the cause)
5. **ChatGPT has no accent setting.** Settings › Voice › Language exists, but the FAQ says it helps ChatGPT "understand your speech more accurately". (Evidence) Why ChatGPT sounds British to Milad is not documented. Likely causes are ChatGPT's own system prompt, memory or locale, none of which reach Argo. (Inference)
6. **Superseded by §0:** Codex desktop keeps voice and language on the ChatGPT account, and its voice list carries an accent per voice. Argo should copy that instead of the custom-voice and accent-setting ideas in §4.

## 0. What Codex desktop does (reverse-engineered, 2026-12-01)

Source: the webview bundle in `/Applications/ChatGPT.app/Contents/Resources/app.asar` (ChatGPT.app 26.1120.50957). Its JS was read straight from the asar; nothing was run. File names are minified chunk names, so they change between builds.

**Evidence: the call body.** In `webview/assets/async/886197.*.js`, the call is created with `POST /wham/realtime/calls?intent=quicksilver&architecture=avas`. The headers are `OpenAI-Alpha: quicksilver=v2`, `originator: codex_desktop`, `Thread-Id` and `Voice-Session-Id`. The body is:

```js
{ sdp, session: {
    delegation: { type: "client" },
    initial_items,              // role/text messages
    instructions: prompt,       // server-configured basePrompt (Statsig), not built in the app
    model: model ?? "gpt-live-1.1-codex",
    voice_session_id } }
```

The body has no `audio.output.voice`, language or accent field. The app-server sideband then gets `thread/realtime/start` with `version: "v3"` and a `transport` of `existingCall`.

**Evidence: Settings › Voice** (`506449.*.js`, labels in the settings registry). These are the voice and language settings:

| Row | Description shown | How it is stored |
|---|---|---|
| **Voice** (under "Voice chat") | "Choose the voice for new voice chats" | `PATCH /backend-api/settings/account_user_setting?feature=voice_name&value=<voice>`. This is the ChatGPT account's voice, shared with ChatGPT. |
| **Language** | "Choose the language you speak or let ChatGPT detect it" | `PATCH …/account_user_setting?feature=voice_main_language&value=<lang>`. The default is `auto`. |

The other rows (Screen context, Voice chat hotkey, Intelligence, dictation, sounds, devices) are not about voice or accent.

**Evidence: the voice list** (module `ku2f` `chatGptVoicesQuery$`, and `CZ9G`) comes from `GET /backend-api/settings/voices?spoken_language=<lang>&voice_mode=wingman`:

- `<lang>` is `voice_main_language`. When that is unset or `auto`, the app sends its own locale.
- The response is `{ selected, voices: [{ voice, name, description, accent, preview_url }] }`.
- The app keeps `accent`, `description`, `name`, `preview_url` and the slug from `voice`.
- So the server decides which voices a language gets, and labels each with an accent. Previews are server audio files (`preview_url`), not calls.

**Evidence: Language options** (module `eLjp`). The options are `auto` ("Auto-detect"), then bare language codes: `en`, `es`, `pt`, `fr`, `de`, `ja`, … `zh-cn`, `zh-tw`, `zh-hk`. There are 76 in all, labelled with `Intl.DisplayNames`. None is a dialect: there is `en` but no `en-GB`.

**Inference.** The only place a region reaches the service is the app locale, which is sent as `spoken_language` when Language is `auto`. On a UK Mac that is likely `en-GB`. That is the most plausible route to British-accented voices in ChatGPT, and Argo never sends it.

**Evidence: name mapping** (module `qiXQ`). Three account voice names map to realtime ids: `fathom→arbor`, `glimmer→sol`, `orbit→spruce`. Every other name is used as-is. The effective voice is the account's `selected` voice, mapped, or the first voice listed.

**Inference.** The call never names a voice, so the service must take the voice, and probably the language, from the account settings above, as ChatGPT does. This explains Argo's result:

- Argo bypasses the account settings by sending `audio.output.voice` from a hard-coded list.
- It never reads or sets `voice_main_language`.
- It never sees `/settings/voices`, which is the only place OpenAI gives an accent per voice.

**Unverified.** These need one authorised read or one call:

- What `/settings/voices` returns for `spoken_language=en-GB` on Milad's account. An attempt to read it from here was refused by the permission check.
- Whether the service honours the account voice when `audio.output.voice` is left out on Argo's route (`/backend-api/codex/realtime/calls`, rather than Codex desktop's `/wham/realtime/calls`).

## 1. GPT-Live voices, accents and language controls

### What GPT-Live is

- **Evidence.** GPT-Live is a model family separate from `gpt-realtime-*`. The prompting guide's template targets `gpt-live-1.1`, and the custom-voices examples use `gpt-live-1`.
- **Evidence.** It powers ChatGPT Voice. The FAQ says "Live is powered by GPT-Live-1.1", or "GPT-Live-1.1 Quip, depending on your plan".
- **Evidence.** The 15 October 2026 release notes announce "GPT-Live-1.1 and new voices", with "more natural accents across languages". The same notes retire Advanced and Standard voice on 11 December 2026.
- **Evidence.** Argo calls `gpt-live-1.1-codex` (`gpt-live-requests.ts:12`). No public doc names that model id. It is the Codex variant that Codex voice uses (`voice-mode.md` §13).

### The voice catalogues

There are three catalogues, and they overlap only partly.

| Catalogue | Voices | Accent documented? |
|---|---|---|
| **ChatGPT Voice**: the FAQ, and Codex `RealtimeVoicesList` v3, which Argo copies | English: Arbor, Breeze, Cove, Ember, Juniper, Maple, Sol, Spruce, Vale, and Bubbie (new). Language voices (new): Viola, Rio (Brazil); Aube, Rivage (French); Sonna, Miko (German); Leher, Neer (Hindi); Himari, Rindō (Japanese); Haetsal, Hanul (Korean); Tinta, Arrullo (Mexican Spanish). Codex v3 also lists Marin, Porto and Selva. | **No.** The nine English voices have only personality descriptors: "Arbor — Easygoing and versatile", "Sol — Savvy and relaxed", "Vale — Bright and inquisitive", and so on. Bubbie is listed under "English" with no accent. |
| **Public GPT-Live API** additional voices (`live-conversations.md`, "Voice options"), alongside standard voices such as `marin` (the default) | British: **Halo** `halo` (F) and **Vesper** `vesper` (M). Australian: Pearl, Quartz, Ripple. Irish: Willow, Stone. North American: Gleam, Meridian. Southern U.S.: Delta, Cinder. Filipino: Beacon. Brazilian Portuguese: Bossa, Tempo. Argentine Spanish: Calandria, Compás, Hornero. Mexican Spanish: Luciérnaga, Destello. Also German, French, Hindi, Japanese and Korean voices. | **Yes**, per voice, in a "Regional influence" column. The doc adds: "Regional influence describes a voice's speaking style. Test the voice with the languages and pronunciation your application needs." |
| **Realtime API** (`gpt-realtime-*`) | alloy, ash, ballad, coral, echo, sage, shimmer, verse, marin, cedar. This matches Codex `RealtimeVoicesList` v2. | No |

- **Evidence.** Codex's `RealtimeVoice` enum holds every name in rows 1 and 3 above, and nothing from row 2. The strings in the bundled Codex binary match: `alloy arbor ash aube ballad breeze bubbie cedar coral cove echo ember haetsal hanul himari juniper leher maple marin miko neer porto rindo rio rivage sage selva shimmer sol sonna spruce tinta vale verse viola`.
- **Evidence.** That binary holds no `halo`, `vesper`, accent, dialect or `en-GB` voice setting. Its only `en-GB` strings are a generic locale table.
- **Evidence.** In Argo's probe for #2405 (`gpt-live-voices.ts:6`), the Codex route created calls for Marin, Porto and Selva but answered their control link with a 404. That is why Argo leaves them out.
- **Inference.** The Codex route serves only ChatGPT's own voice set, so it would most likely refuse `halo` and `vesper` too. Only a probe can tell (§4).
- **Inference.** Each built-in voice is a recorded or generated speaker, so it carries a base accent. For the nine ChatGPT English voices that base is North American. Two pieces of evidence support this. OpenAI labels its own North American voices "Natural", and every prompt-to-voice example in the GPT-Live guide that does not ask for an accent says "General American accent". This explains "they all sound the same, and American": the nine voices differ in timbre and personality, not accent. Argo's preview also has every voice say the same greeting (`voice-previews.ts:14`), which hides the differences further.

### Is there an accent, language or locale parameter?

- **Evidence.** No. The GPT-Live session fields are `model`, `instructions` (up to 16,384 tokens), `input` (history), `audio.output.voice`, `delegation`, `store`, and the wake and idle settings (`live-conversations.md`, "Configuration fields"). None is a language, locale or accent.
- **Evidence.** Codex's `ConversationStartParams` has no language field either.
- **Evidence.** On the Codex route, Argo's probe found that only `ack_filler` and `initial_items` were honoured beyond the basic fields. Noise reduction, turn detection and text output dropped the call (#2469, `gpt-live-requests.ts:41-44`).
- **Evidence.** Input transcription language (`audio.input.transcription.language` in the Realtime API) is not a GPT-Live session field.
- **Inference.** Even where that field exists, it sets the language for transcribing the user's audio, not the model's spoken accent. It would not help here. I did not re-read the API reference on this point.

### How instructions steer accent, and how well

- **Evidence.** The GPT-Live guide, under "Accents": "Start with a voice whose regional influence fits your use case. For accents not covered by standard voices, you can also prompt for an accent in the personality prompt or try a custom voice created from a speaker with that accent."
- **Evidence.** The custom voices guide: "`gpt-live-1` supports custom voices with English accents. To use an accent, also specify it in `session.instructions`, such as 'Speak British English' or 'Speak Irish English.'" Its example is `"instructions": "You are a helpful voice assistant. Speak British English."`
- **Evidence.** The guide's British example is a prompt-to-voice design: "a distinctly posh, contemporary educated southern English accent. Use polished non-rhotic British English, precise consonants…".
- **Evidence.** It shows a stock-voice accent in the instructions too: "Use a strong, clearly audible Minnesota Upper Midwestern English accent consistently."
- **Evidence.** The Realtime prompting guide, "Control language and accent separately", warns against "Mirror the user" or "Adapt to the user's accent": "The model may interpret accent, filler words, backchannels, or isolated foreign words as a reason to switch languages."
- **Evidence.** Its accent template:

  ```
  ## Accent
  Speak English with a light Australian accent.
  - Keep the accent stable from the first word to the last.
  - Do not exaggerate the accent.
  - Do not change response language based on the user's accent.
  ```

- **Evidence.** The same guide on limits: "vague accent prompts can cause drift", and "Prompting can steer accent, pacing, and delivery, but it cannot fully replace voice design."
- **Evidence.** On language, the GPT-Live guide says to write "Speak [language] unless the user asks to switch". It also says: "Write the prompt and examples in the language you want the assistant to speak". To open in a set language, send the greeting instruction as a `developer` message in `session.input`.
- **Do some voices respond better?** OpenAI gives no ranking for GPT-Live or ChatGPT voices. The only statement is that `gpt-realtime-2` "can follow accent instructions more strongly", which is a different model. (Evidence of absence.)
- **Inference.** A voice whose base is close to the target will hold the accent better than one that must be pushed far. That is why the guide says to start from the voice's regional influence. Among ChatGPT's voices, only listening can tell which ones move furthest towards British.

## 2. The ChatGPT app

- **Evidence.** Settings › Voice › Voice offers the nine English voices, plus "Additional voices for Live" grouped by language. The FAQ notes that "The voices shown may vary by region and account."
- **Evidence.** Settings › Voice › Language: "If Voice detects the wrong language, choose the language you speak most often to help ChatGPT understand your speech more accurately." Also: "You can also ask ChatGPT during a Voice conversation to speak a different language." The FAQ has no accent setting.
- **Evidence.** "Preset ChatGPT personalities do not currently apply to Live."
- **Inference** (OpenAI does not document how the app is built):
  - The app picks a voice from the same catalogue Codex lists.
  - The Language setting feeds speech recognition and the session's opening language, through the system prompt or `input`.
  - ChatGPT adds its own system prompt, user memory, custom instructions and possibly the account locale. If ChatGPT sounds British to Milad, the likely reason is one of these: the en-GB locale, his memory ("I'm in the UK"), or a request made in an earlier conversation. None of them reaches Argo's call.
  - "Mirroring" the user's accent is not a documented ChatGPT feature. It is unclear whether ChatGPT really sounds British or simply sounds less American; a side-by-side recording would settle it.
- **App-only vs API:**
  - **App only:** the Language setting, memory, personalisation, and the ChatGPT voice set through the ChatGPT route.
  - **API (public GPT-Live):** accent-labelled voices (`halo`, `vesper`), prompt-to-voice custom voices (generally available), and recorded custom voices (approved customers only).
  - **Codex route (Argo's path):** the ChatGPT voice set, `instructions`, `initial_items`, `ack_filler`. There is no evidence that it accepts API custom voice ids or `halo`/`vesper`.

## 3. What Argo sends today

### The call

**Evidence.** `gpt-live-requests.ts` sends one POST to `https://chatgpt.com/backend-api/codex/realtime/calls?intent=quicksilver&architecture=avas`, with `openai-alpha: quicksilver=v2` and the ChatGPT token from the installed Codex. The body is `{ sdp, session }`:

```json
{
  "model": "gpt-live-1.1-codex",
  "instructions": "<Argo's persona>\n<How you speak: …>\n<The person's own instructions for every call: …>",
  "audio": { "output": { "voice": "sol" } },
  "delegation": { "type": "client", "ack_filler": true },
  "initial_items": [
    { "type": "message", "role": "developer", "content": [{ "type": "input_text", "text": "<Session briefing>" }] },
    { "type": "message", "role": "developer", "content": [{ "type": "input_text", "text": "<opening note>" }] }
  ]
}
```

The session has no language, locale, accent or transcription field.

### The instructions

**Evidence** (`gpt-live-instructions.ts`):

- Argo's fixed persona comes first, eleven English sentences: "Your name is Argo. You are the voice of a coding Agent…". It names no accent or language.
- "How you speak: {style}" follows, only for a custom voice. It holds the custom voice's "How it speaks" description.
- "The person's own instructions for every call: {instructions}" comes last.
- A preview call is told only: "This call only lets the person hear your voice. Say what you are asked to say, exactly, and nothing more." It adds the style for a custom voice. Then it is asked to say "Hi, I'm {label}. This is how I'll sound on your calls."

### Milad's stored settings

**Evidence** (read-only, `~/.argo/argo.db`):

- Provider: `gpt-live`.
- Voice: `sol`. No custom voices, so no style line is sent.
- Instructions: who he is, the assistant's name, and to report only from evidence. No accent or language.
- Opening note: be proactive, don't interrupt, use the screenshot tool, add filler sounds. No accent or language.

So the call is `sol` with no accent words at all.

### The settings screen

**Evidence** (`packages/client/src/screens/settings/conversation`). Settings › Conversation offers:

- Conversations on or off.
- **Conversation provider** (GPT-Live, marked experimental).
- **Voice and instructions:**
  - A **Voice** picker with search, listing the provider's 23 voices by name only. GPT-Live publishes no descriptions, so no accent or personality appears.
  - **New custom voice…**, a dialog with **Name** ("Narrator"), **Speaks with** (a built-in base voice), **How it speaks** ("A calm documentary narrator, unhurried and warm.") and **Preview**.
  - **Opening note**.
  - **Instructions for every Conversation** ("Call me Sam. Keep answers short.").
- **During a Conversation:** the filler line and the silence timeout.
- Devices.

There is no language, locale or accent setting anywhere in the client, contracts or engine.

**Evidence.** A custom voice is not an OpenAI custom voice. It is a built-in voice plus a "How it speaks" line in the instructions (`voice-choice-rules.ts` `spokenWith`). That is the same mechanism OpenAI documents for accents.

## 4. Why Argo differs, and what to do

### Why Argo sounds American and ChatGPT doesn't

- **Evidence.** The voice Milad uses (`sol`), like every ChatGPT English voice, has no British label. Argo tells it nothing about accent.
- **Inference.**
  - The voice's General American base therefore comes through unchanged. All the English voices share that base, so they sound alike.
  - In ChatGPT, whatever steers it British (locale, memory or personalisation, or an earlier request) is part of ChatGPT's own prompt and settings. Argo's call on the Codex route starts with none of that.
  - The Codex route also hides the one structural fix the public API has: voices with a British regional influence.

### Recommendation

1. **Today, no code:** in Settings › Conversation › Voice, choose **New custom voice…**:
   - **Name:** "British".
   - **Speaks with:** try Arbor, Vale, Cove and Sol in turn.
   - **How it speaks:** use the wording below, built from OpenAI's documented phrasing ("Speak British English", the Realtime guide's stability lines, the London voice design). It skips "mirror my accent", which the guide warns against.

   ```
   Speak British English with a standard southern English accent (Received Pronunciation): non-rhotic, so "car" has no R sound, with British vowels, as in "bath" with a broad A and "water" with a clear T. Keep the accent stable from the first word to the last, including short replies and fillers. Do not exaggerate it. Use British vocabulary and spelling. Respond in English; do not change language because of the person's accent.
   ```

   Press **Preview** on each base voice and keep the one that holds the accent best. Each preview is a short call that says one greeting and opens no microphone. Argo caches the clip per voice, style and name, so replaying it later is offline.

   Optionally, also put "Speak British English." in Instructions for every Conversation, so the accent survives a later voice change.

   **Unverified:** how strongly each ChatGPT voice follows this. OpenAI says prompting "cannot fully replace voice design", so some drift is possible.

2. **Probe the British voices.** Before changing any code, run one preview-style call on the Codex route with `audio.output.voice` set to `vesper`, then one with `halo`. Use the same harness as the #2405 probe, from Node, not the phone.
   - If the call connects, add both to `serviceVoices`. They are the documented British voices.
   - If the link answers 404, as Marin's did, they are off the table on this route. Note it in `gpt-live-voices.ts`, as was done for Marin, Porto and Selva.
   - This needs a live call. Run it only when the Mac and Milad's subscription are free for it.

3. **Make accent a first-class setting** if Milad wants it beyond his own custom voice. It would be an **Accent** choice: "Voice default", then British, Irish, Australian, North American, and so on. It adds one instruction block to every call, worded as above and placed right after Argo's persona. It is not a language setting. GPT-Live has no language field, and the guide says to keep language and accent apart. Do not build this before a design exists. Two options to draw in Paper:
   - **Option A, an Accent row in "Voice and instructions".** A row under Voice that opens a single-choice list of accents. Previews and calls use it with every voice, built-in or custom. It is simple and matches ChatGPT's single Language row, but it is one more setting.
   - **Option B, an Accent field in the custom voice dialog.** Add an **Accent** picker under **Speaks with** in New custom voice. Its line is joined to "How it speaks", so the accent belongs to the voice and shows in the picker subtitle ("British · Arbor"). If (2) succeeds, the voice picker groups built-in voices by OpenAI's "Regional influence" instead. This keeps the settings screen the same size, but built-in voices then get an accent only through a custom voice.

4. **Test offline, as far as possible:**
   - **What Argo sends** can be tested offline. `gpt-live-instructions.integration.test.ts` already captures the creation body against a fake service (`instructionsSent`). A test can assert that an accent choice or style puts the accent block into `session.instructions` in the right order and leaves `audio.output.voice` alone.
   - **What the voice sounds like** needs at least one live preview. Neither OpenAI nor Argo has an offline renderer for GPT-Live voices, and the TTS models use different voices and a different model.
   - The cheapest live check is Settings' Preview: one sentence, no microphone. Its cached clip can be replayed offline afterwards.
   - For a fair A/B test, preview the same base voice with and without the accent line. The cache key includes the style, so both clips are kept.

## Open questions

- Does the Codex route accept `halo`, `vesper`, or a prompt-to-voice custom voice id? Settling this needs one live probe (§4.2).
- What does ChatGPT actually sound like for Milad, and which voice is he using there? A short recording would show whether ChatGPT is British or only less American, and which of his ChatGPT settings (Language, memory) differ.
- Does the Codex route take a language or locale field it does not document? Codex sends none, and nothing in the binary suggests one.
