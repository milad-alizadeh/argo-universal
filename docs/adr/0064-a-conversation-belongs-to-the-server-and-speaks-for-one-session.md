---
status: accepted
---

# A Conversation belongs to the Server and speaks for one Session

Owner-approved decision, 2026-11-18, reached in a grilling Session after two spikes against the live service. The pipeline evidence is in [`docs/research/voice-mode.md`](../research/voice-mode.md), section 13.

Renamed by the owner, 2026-11-20: the feature was called a "Voice call" and is now a **Conversation**, and a **Voice** is only one voice a Conversation speaks with. The words changed; no decision did. The file was `0064-a-voice-call-belongs-to-the-server-and-speaks-for-one-session.md`. The Operations of the exchange are now `conversation.*`; those of one voice, such as `voice.setVoice` and `voice.preview`, keep `voice.*`.

A person can talk to a Session instead of typing. A Conversation is attached to one Session on any Agent. A voice model hears the person and speaks back; when the person asks for work, the Server sends it to the Session's Agent as a Prompt and tells the voice what the Agent answered. The Server owns the Conversation and the App only carries sound, so one design serves every Agent and every Conversation provider.

## Decision

- **The Engine owns the Conversation.** Its lifecycle is one XState machine in the Engine (ADR-0003). The Engine holds the Conversation provider's control link, receives what the person asked for, and sends replies back. A Conversation ends when the person ends it, when the Agent ends it, after an idle stretch, when its Session closes or is archived, when its App Connection is gone beyond the reconnect grace period (amended below), when the Engine restarts, and when the control link is lost for more than a few seconds.
- **The App carries only sound.** It captures the microphone, plays the voice, and draws the Conversation. Audio travels straight between the App and the Conversation provider; the Engine relays only the connection offer and answer. The Engine receives raw audio on the control link as a side effect and discards it. Audio is never written anywhere.
- **A Conversation is attached to one Session.** It stays with that Session when the person looks at another one. One Conversation runs per App. The Session's Agent already has Argo's Operations, so it can start, prompt and watch other Sessions with no voice-specific work. Proposed, pending Milad's approval (#2967, [ADR-0073](0073-the-app-keeps-one-query-cache-keyed-by-server-and-a-page-carries-its-server.md)): the Conversation's host is pinned to the Conversation's Server, above any page's Server scope, so looking at another Server never ends or remounts it.
- **Conversation providers sit behind one interface.** A provider starts a Conversation from an offer, reports what the person and the voice said, reports each request for work, accepts text to speak or to keep as background, and ends the Conversation. The interface names no vendor; only the provider module does.
- **A request for work is a Prompt sent by the Conversation.** The Conversation is a Prompt sender (ADR-0012). The Prompt goes through the Server's prompt queue (ADR-0054) like any other: it steers a running Turn when the Agent supports that, and otherwise waits its turn. Because Argo sent the Prompt, the Turn has a start, a user side and a stop reason like every other Turn.
- **The Feed is the transcript of the person and the voice, plus the Agent's work.** What the person said and what the voice said in its own words are stored as Feed rows; the voice's Read-out of an Agent's result is not (amended below). The Agent's Turn is drawn as usual. The text passed between the voice and the Agent is stored and never drawn.
- **The Session is the Conversation's memory.** A Conversation keeps nothing between Conversations. A new Conversation is briefed from the Session's title, working folder and recent Feed, which includes the earlier Conversation's transcript.
- **Every Agent is told how to answer a voice.** The first Prompt of each Conversation carries an instruction to mark each message as progress, as a result, or as silent analysis. The Feed strips the marks, and drops silent analysis whole (amended below). An unmarked message counts as progress until the Turn ends.
- **Spoken consent is the person's own.** The voice announces a Permission request in plain words from the request's title, kind and target. The person's spoken allow-once or reject is applied through the same path a click uses (ADR-0044), and only when a spoken turn of the person's arrived after the announcement. Always-allow stays a click. Saying "stop" cancels the Turn.
- **GPT-Live is the first Conversation provider and runs on the ChatGPT subscription.** The Engine asks the installed Codex for a ChatGPT token, holds it in memory for the length of a Conversation, never stores it and never refreshes it (ADR-0004). The provider is usable only when Codex is installed and signed in. It uses a private ChatGPT endpoint, so Settings labels it experimental.
- **Desktop first.** The first version runs in the desktop App only. Mobile needs a native audio module and its own drawing of the Conversation.

## Considered options

- **Let Codex's app-server run the Conversation, on a socket shared with the Codex adapter.** Spiked and working, but it serves Codex Sessions only, and a Turn the voice starts reaches ACP with no start, no stop reason and no user side. Rejected for the direct route, which costs about the same and serves every Agent.
- **A hidden Codex Session that coordinates other Sessions through Operations.** Works with what was already proven, but every request takes two hops, spends Codex tokens on relaying, and the voice never talks to the Session on screen. Kept only as the fallback if the private endpoint closes.
- **The public OpenAI Realtime API.** Documented and stable, but it bills an API key, against ADR-0004's subscription rule. It stays available as a later Conversation provider.
- **An app-wide voice assistant attached to no Session.** Rejected for the first version: the Composer button implies the Session in front of the person, and a second kind of target can be added later without changing the provider interface.
- **An Operation that answers a Permission request.** Rejected: any Agent, and anything holding the control token, could then approve an Agent's own request. ADR-0044's exception for consent stands.
- **Argo's own OAuth sign-in to ChatGPT.** Rejected: OpenAI registers no third-party client, so Argo would present Codex's client id, and two refreshers of one rotating token sign each other out.

## Consequences

- The private endpoint can change without notice, and its use from a client other than OpenAI's may be against OpenAI's terms. The owner accepted this. A breakage shows as GPT-Live being unavailable, never as a broken Session.
- The voice hands over work only while the Engine holds the control link. If the link drops and the Conversation continues, the voice keeps saying it is working while nothing happens. Ending the Conversation on a lost link is therefore a rule, not a nicety.
- A person with a Claude Session and GPT-Live spends two subscriptions: voice on ChatGPT, work on Claude.
- The Engine handles the person's voice in passing even though it stores none of it.

## The Agent's answer is the record, so the Read-out is not stored

Owner amendment, 2026-11-19. On live Conversations the Agent's answer showed twice: once as the Agent's message, and again as the voice saying it in its own words, first as live words at the Feed's tail and then as a stored row. Silent analysis also showed in the Agent's message, and the voice was told it.

- **A Read-out is never a Feed row** (superseded by the proposal at the end of this ADR). When the Engine hands the voice an Agent's result to speak, what the voice says next, until the person speaks again, is a Read-out: it is neither stored nor drawn as live words. The Agent's message is the record and the Read-out only repeats it. The person's words, the voice's own replies, and the voice turn already under way at the hand-over, such as its filler line, stay rows.
- **Silent analysis is dropped whole.** A section marked as analysis, up to the next mark, is left out of the Agent's message wherever it is read, and the voice is never told it. The instruction already says analysis must stay silent; telling the voice in the background broke that.
- **Hanging up keeps what was said.** Words the voice or the person had said when the Conversation ended are stored like any others, unless they are a Read-out.

## Custom voices and instructions, open to Agents and the CLI

Owner amendment, 2026-11-19 (#2469). The Conversation's Operations stay App-only, with these exceptions beside `conversation.hangUp`: `conversation.getSettings`, `voice.listVoices`, `voice.setVoice`, `voice.setLanguage`, `conversation.setInstructions`, `conversation.setOptions`, `conversation.listDevices` and `conversation.chooseDevices`. Agents and the CLI run them like any other settings change: reading is `read`, changing is `confirm`. They grant nothing, and change only what the next Conversation speaks with and is told, except volume and microphone gain (below). Starting, ending and previewing a Conversation, reading its status, turning Conversations on or off and choosing the Conversation provider stay the App's.

- **~~A custom voice is a built-in voice plus a description.~~** Superseded on 2026-12-01 by "The voice and its language belong to the ChatGPT account" below.
- **Argo's own instructions always come first.** A Conversation is told Argo's fixed instructions, then the person's custom instructions, then the Session's briefing. Nothing the person writes comes before Argo's words.
- **Settings are kept on the Server.** Custom instructions and the Conversation options live in the Server's settings, so every Device reads the same values. The voice and its language do not; see below.
- **A change applies from the next Conversation.** GPT-Live refuses new instructions on a running Conversation: a `session.update` sent on the control link is answered with `immutable_field_update`, "Instructions cannot be updated after initialization" (live probe, 2026-11-19, #2469). Codex never sends one on a WebRTC Conversation either. So the voice and the instructions are read when a Conversation is created.
- **Conversation options are Argo's, unless the service honours them.** `conversation.setOptions` keeps the filler words, an opening note, the idle timeout, the volume and the microphone gain. Only two go to GPT-Live: the filler words (`delegation.ack_filler`) and the opening note (a developer item in `initial_items`), both proven on the live service. Other session fields we probed, such as noise reduction, turn detection and text output, break the Conversation, so Argo does not offer them.
- **Volume and microphone gain reach a running Conversation at once.** The App applies them to its own sound, so they travel in the Conversation status every App already watches, and a change from an Agent or the CLI is heard without a new Conversation. Everything else in the Conversation options applies from the next Conversation.
- **Microphone and speaker stay each Device's own.** A Device keeps its own choice, since another Device has other microphones and speakers. Each App that can carry a Conversation reports its microphones, speakers and choice to the Server over its own Connection (the `conversation.devices` stream, App plumbing like `navigation.requests`), and subscribes again when they change. `conversation.listDevices` and `conversation.chooseDevices` act on one App: the one carrying the running Conversation, else the one that started the last Conversation, else the one that connected last. The Server pushes the choice to that App, which keeps it as if chosen in Settings › Conversation; a running Conversation moves to it at once.

## A voice's greeting is recorded once and replayed

Superseded on 2026-12-01 by "The voice and its language belong to the ChatGPT account": a preview plays the provider's own sample, and no clip is recorded or stored.

Owner amendment, 2026-11-19. A preview opens a provider call, so each tap in Settings › Conversation took several seconds, and a second tap while one loaded missed. The provider seam is unchanged: the Engine still relays only the offer and the answer, and still never hears a Conversation.

- **Preview clips are the one case where the App hands audio to the Server.** The first preview of a voice plays live as before. The App records the voice's side of that Conversation once the greeting has been said whole, and uploads it with `voice.storePreviewClip`. The Server stores it, for replay only. No Conversation, no microphone and no speech of the person is ever recorded or sent.
- **The App replays it, the Server does not play it.** Before a preview the App asks `voice.getPreviewClip`. A stored clip plays on the App's own speaker with no provider call; with none stored, the preview plays live and is recorded.
- **A clip is kept by what changes how it sounds.** The key is the Conversation provider's id, the built-in voice, the custom voice's description and the name it greets with. Editing a custom voice's name or description, or choosing another provider, asks for a new clip. Old clips are not deleted; they are only unused.
- **A clip is whole or not kept.** A preview let go of early, a recording that fails and an upload that fails keep nothing, so the next tap records again.
- **Stored in the Server's home.** One file per clip under `voice-previews`, written whole or not at all. The Operations are App-only.
- **Phones.** Only a browser or Electron page carries Conversation audio today, so only it records. A native App has no Conversation connection, and so no preview.

## The voice and its language belong to the ChatGPT account

Owner amendment, 2026-12-01 (#2813). Every voice Argo offered sounded alike and American, while Codex desktop and ChatGPT gave the owner a British voice. Codex desktop, read from ChatGPT.app 26.1120.50957 ([`docs/research/gpt-live-voice-accent.md`](../research/gpt-live-voice-accent.md) section 0), names no voice when it creates a call. It keeps the voice and the spoken language on the ChatGPT account, and lists voices from the account with an accent for each. Argo copies it rather than keeping its own.

- **The account holds the voice and the language.** Choosing a voice writes the account's `voice_name`, and choosing a language writes `voice_main_language`, as Codex desktop does. ChatGPT and Codex use the same choice. The Server stores neither.
- **The account lists the voices.** The voices offered are the ones the account lists for the spoken language, with each one's name, description, accent and sample. With the language on Auto-detect, the App's own language is asked for, as Codex desktop asks for its own.
- **The languages are Codex desktop's.** Auto-detect, then the same language codes.
- **A call names no voice.** The call is created with the fields Codex desktop sends, so the service speaks with the account's voice.
- **A preview plays the provider's sample.** It makes no call, records nothing and stores nothing, so `voice.preview`, `voice.getPreviewClip` and `voice.storePreviewClip` are gone.
- **No custom voices.** `voice.saveCustomVoice` and `voice.deleteCustomVoice` are gone. How the voice should speak goes in the person's instructions.

## Argo reads a Spoken answer; the voice sends no reply form

Owner amendment, 2026-11-20 (#2412), after the third spike against the live service (#2406, [`docs/research/voice-mode.md`](../research/voice-mode.md) section 14). The design asked the voice to send a fixed reply form bound to one Permission request. It cannot: in 19 hand-overs the voice never sent a form. Each hand-over was the person's turn transcript, word for word, naming that turn in `user_bidi_turn_id`, and GPT-Live offers no tool channel. Spoken consent stays the person's own, and Argo now reads the answer instead of the voice.

- **The voice is told the request in plain words.** The Agent's name, what kind of thing it asks to do, its title and what it acts on (a command, a file, or an Argo Operation's id), then: ask the person "allow once, or reject?" and hand over their answer in their own words. The request itself, its options and its ids never reach the voice.
- **A hand-over answers the request only when all of these hold.** Its words read as an answer. It names a turn of the person's whose words first arrived after the announcement. That turn's final words arrive within about a second, since they land 41 to 434 ms after the hand-over, and they read as an answer too. The announced request still waits. Anything else applies nothing, the request stays open, and the voice is told so and asks again.
- **Argo owns the words.** An answer is an utterance made only of answer words: allow words such as "allow", "yes" and "go ahead"; reject words such as "reject", "deny" and "no"; and filler such as "it", "that", "once" and "please". Any negation ("no", "don't", "not") makes it a reject, never an allow, so "Don't allow it" rejects. "Always" asks for always-allow, which is still only a click; the voice is told so and nothing is applied. Words that are not an answer are a request for work, as before.
- **Applied as a click is.** The Engine picks the waiting request's option of that kind and applies it through the same hand-written procedure as `session.answerPermission`. It is not an Operation, so ADR-0044's consent exception and the Operation mutation gate are unchanged. An Agent that offers no allow-once or reject option leaves the request to the screen.
- **The voice repeats Argo's outcome.** The reply says what was applied ("Allowed once: …", "Rejected: …") or that nothing was. A request settled by a click before the spoken answer lands is answered "Nothing was applied". A settled request can be named this way for five seconds only; after that, or once its Turn ends, a "yes" is a request for work again. A spoken answer still waiting for the person's final words when the call ends applies nothing.
- **"Stop" is unchanged.** A hand-over that only asks to stop cancels the running Turn and any request it waits on, and the call goes on. A lone "Stop." is often not handed over at all, because the voice takes it as an interruption; the Composer's Stop button covers that case.

## Screen sight (#2473)

Owner spec, 2026-11-19. An Agent and the voice can see the person's whole screen as one still picture. Owner amendment, 2026-11-20: no permission prompt. Nothing asks the person before a capture, not a Permission request, not a spoken ask and not the system's display picker; the safeguards are the Device switch, which is off until the person turns it on, the one Notice shown for each attempt, and that the picture is never kept.

- **The Voice provider interface gains one optional capability: send an image.** A call that can carries `look`, which gives the voice one still frame as background it may look at, never as something to say. The call tells the Engine when it answers whether it has `look`. A call without it changes nothing else: the Engine takes no picture for it, and Agents still see the screen through the Operation.
- **The voice asks for a frame through the request-for-work path.** A `frame.requested` event reaches the call's relay as a `work.requested` does, and the call's relay answers it. The Engine asks the App, then hands the image to the provider.
- **The Operation `app.screenshot` is `act`.** An Agent calls it with no Permission request, as does the person. It answers `captured` with the image, `refused` (`off`), `not_opened` or `not_available`, and never claims a picture it did not take.
- **The Server asks the one desktop App on the Server Device.** The App tells the desktop main process each change of its Device preference, off by default and reported again at startup, and main answers `refused` with `off` to every capture until it is told yes, so no caller of the preload can skip the switch and turning it on or off needs no new subscription. The desktop App takes the picture of the main display itself, through its preload, with no picker, and owns the words about system permission; it answers each capture request over its own Connection; only the Connection that was asked can answer. With no such App the answer is `not_opened`. A browser share-prompt fallback was removed: the web has no capture path, because the Server asks only the desktop App.
- **The picture is never stored and never drawn in the Feed.** An Agent's Tool call settles as `captured` without the image; the image reaches the Agent as an image through its MCP result, and reaches the voice through `look`. The Feed gets one Notice that a capture was taken, and by whom.
- **GPT-Live reports that it cannot send an image** until a still frame is sent on a live call and the voice describes it (`docs/research/voice-mode.md`, section 15). Until then this ships as the Operation alone for Agents.

### Screen sight on a Paired Device

Owner amendment, 2026-12-03. An Agent can pass an explicit Paired Device ID to `app.screenshot` to see the foreground Argo window on iOS or Android. Calls without a Device ID still reach the desktop App on the Server Device. The voice keeps its desktop capture path.

- The Server sends the request to one listening App Connection for the authenticated Device ID. Only that Connection can answer. The mobile App listens on the Connection to the Server it is showing. Proposed, pending Milad's approval (#2967, [ADR-0073](0073-the-app-keeps-one-query-cache-keyed-by-server-and-a-page-carries-its-server.md)): the listener no longer follows the Server the App is looking at; it sits outside any page's Server scope, so looking at another Server never drops it. A missing or disconnected App answers `not_opened`. A capture that times out or cannot read an active Argo window answers `not_available`.
- The existing Screen sharing switch under Settings → Agent access is off by default on the Device. The App checks it at capture time. Each Agent attempt leaves one Notice in the requesting Session's Feed.
- The App captures its own active window and sends one bounded JPEG in memory over the Connection. The image is returned as an MCP image and kept out of the Feed, Tool call history, and Blob storage.

## The voice watches the Sessions its Session started

Owner amendment, 2026-11-20 (#2506, #2507). A Session started during a Conversation stopped on an Elicitation, and the voice never said so: the decision above left watching other Sessions to the Session's Agent, and an Agent only looks when it is asked. Codex desktop pushes a child's final status and last message into its parent's context without starting a Turn, and sends a child's approvals to the person, not to the parent's model ([research](../research/codex-subagent-notifications.md)). Argo does the same for the voice.

- **The Server tells the voice; nothing is polled.** While a Conversation runs, the Engine watches the Started Sessions and Agents of the Conversation's Session: those running when the call starts and any started during it. It does not watch the ones they start. What it hears goes to the voice as speech, never as a Prompt, so no Agent Turn starts and no Agent tokens are spent.
- **What the voice says:** a watched Session or Agent finished, with its last Agent message; it failed, with why; or it is stopped on an Input request, a Permission request or an Elicitation, with its title or question. Each is said once. The call's own Session's Elicitation is answered on screen. A proposal at the end of this ADR makes a Started Session's request a Spoken answer.
- **Stuck means waiting on the person.** A watched Session that waits on an Input request is said; there is no timer for a Turn that is merely slow, as Codex has none.
- **What the Agent says outside a Turn is read whole.** A reply to a hand-back or a task notification can settle with no Turn and keep growing while the Agent streams it, so the voice hears it once it stops growing. A result is spoken; progress stays background and silent analysis stays silent, since no Turn end comes to speak them.
- **Nothing new is drawn.** What the voice says is stored as the voice's transcript rows, as before.

## A busy Session holds one waiting Prompt from its Conversation

Owner amendment, 2026-11-21. While the Session's Turn ran and its Agent could not be steered, every request the voice handed over waited as a Queued Prompt of its own, so a voice that kept asking filled the queue, and each Prompt repeated the voice instruction because none had started yet.

- **A request joins the Conversation's Prompt still waiting.** While a Queued Prompt from the Conversation waits, is not starting and no App holds it for editing, a new request from the Conversation is added to its end instead of queuing a Prompt of its own. One Turn takes them together, and every request in it follows that Turn. Once that Prompt starts, or while the person edits it, the next request queues as before. A paused queue does not join: the waiting Prompt stays as it is, and the new request is a Prompt of its own. Prompts from anyone else never join.
- **Only the first Prompt carries the voice instruction.** It is counted as given once a Prompt carrying it is sent, even if that Prompt is still queued; it is given again only when that Prompt is refused or leaves the queue without a Turn. (amended below)
- **The queue shows what the person asked.** A Queued Prompt's row is read without the voice instruction, and editing it keeps the instruction for the Agent.

## A brief App reconnect keeps the Conversation

The owner approved this amendment on 2026-11-22. An explicit hang-up still ends the Conversation immediately. When the App Connection closes, the Engine allows 15 seconds for the same running App on the same Device to reconnect, because the Server cannot always distinguish a quit from a network interruption. If the App does not return in time, the existing App-disconnected Notice records the end. Audio stays with the original peer, so a fresh App instance cannot take over the Conversation.

## Every Prompt from a Conversation repeats the voice instruction

Owner amendment, 2026-11-30. An Agent compacted its context two minutes into a Conversation, and its summary kept no copy of the instruction the first Prompt carried. Every message after that was unmarked, so each counted as progress, and only the Turn-end fallback read an answer out.

- **The first Prompt still opens with the instruction.** It is counted as before, and it still tells a Conversation's opening request from a follow-up.
- **Every later Prompt repeats it for the Agent alone.** The Engine sends it as an Agent-only block of its own ahead of the Session history, so it never reads as past dialogue. A request that joins a waiting Prompt reaches the Agent inside that Prompt, which already carries the instruction.
- **The Feed and the queue keep the request as spoken.** A later Prompt's row never shows the instruction.
- **The Server's log traces each read-out.** It notes what the voice is handed to speak, with its size, and whether the voice began reading it out or the person spoke first, so a voice that stays silent leaves a trace.

## The voice waits for the person to finish speaking

Owner amendment, 2026-12-01 (#2811). The voice spoke a Started Session's hand-back, a Schedule's check-in and a task notification over the person mid-sentence. GPT-Live takes turns itself and cannot be told how (sending turn detection ends the Conversation, above), and it speaks a `speakable` append as soon as it arrives. So Argo now chooses when to send. This changes "The voice watches the Sessions its Session started": news is no longer said as it comes.

- **News waits while the person speaks.** From the person's first words until their turn ends and about a second of silence follows, what the voice would be told waits. It is then told in the order it came, spoken and background alike. A turn that never ends releases it after three seconds with no word from the person.
- **Urgent words never wait.** The answer to the person's own request, a Permission request, a picture of the screen, a failed Turn, a failed Started Session, and a Session or Agent waiting on the person are told at once.
- **Only the person's speech holds it.** The voice's own speech does not. (amended below)
- **A Conversation that ends drops what waits.** The Agent's messages are in the Feed.
- **A held result is still a Read-out** (stored as voice rows if the proposal at the end is approved). The Read-out starts when the voice is handed the result, so a result that waited is not stored when the voice says it.

## Unsolicited results wait for the voice to finish speaking

Owner amendment, 2026-12-03. GPT-Live folded a Schedule's update into a voice turn that was already under way. It spoke only part of the update.

- An active voice turn also holds news. Once that turn ends and the person is quiet under the rule above, the Engine hands over each held result in full and in arrival order.
- Proposed, pending the owner's approval: a voice turn that never ends releases held news after three seconds with no word from the voice, as a person's turn does.
- This includes results from Schedules, delegated results, and other Turns the person did not prompt by voice.
- Answers to the person's voice Prompts still go straight to the voice, including a final answer picked up at Turn end. The other urgent words above also go straight to the voice.

## Proposed: a Read-out is stored as voice rows

Proposed 2026-12-05, pending Milad's approval. It would reverse "A Read-out is never a Feed row" in the amendment of 2026-11-19. Words the voice said as a Read-out went missing from the Feed, so the transcript looked incomplete.

- **Everything the voice says is a Feed row.** The person's words, the voice's own replies and its Read-outs are all stored and drawn as transcript rows, in the order spoken.
- **A Read-out is still tracked.** The Server still logs it and confirms the result was said; it is no longer left out of the Feed.
- **The Agent's message stays.** The Feed may show a result as the Agent's message and again as the voice's words.

## Proposed: the voice is sent the start of a long Agent message

Proposed 2026-12-05, pending Milad's approval. It would change "nothing is dropped" in the pieces the voice is sent. Live probe against GPT-Live: with about 40 pieces of 500 bytes queued as `speakable` updates, the voice never heard the person's next question; with 8 it did. A real 85-minute Conversation was handed 95 results and 105 updates, and the voice took 9 to 85 s to begin some read-outs.

- **The voice gets at most two pieces of one Agent message.** The second ends with "The rest is in the Feed." when the message was cut. The Feed keeps the whole message.
- **It still applies to results, progress and typed Prompts alike.**
- **Not covered:** many short messages in a row still queue. A limit on the queue as a whole is a separate decision.

## Proposed: the voice hears an Agent message once it stops growing, inside a Turn too

Proposed 2026-12-06, pending Milad's approval. It extends "What the Agent says outside a Turn is read whole" to messages inside a Turn. An Agent message in a Turn settles only when the Turn ends (ADR-0024), and the voice was told it only then. In a live Conversation one Turn ran for seven minutes while the Agent watched helpers and took each spoken request into the same Turn. Every answer it gave in that time, such as the two questions the person asked for, waited, so the voice said only its filler. When the Turn ended the voice was handed 22 pieces at once and summed them up in its own words.

- **An Agent message is heard once it stops growing.** Inside or outside a Turn, the voice is told a message once nothing more arrives for it for a moment, once the Agent starts another row, or once it settles, whichever comes first. Each message is told once.
- **The marks still decide what is said.** A result is spoken, progress is background, silent analysis stays silent, and an unmarked message still counts as progress until the Turn ends.
- **The Feed is unchanged.** Rows still settle when their Turn ends.

## Proposed: the person shares a Device's screen with a Session

Proposed, pending Milad's approval, 2026-12-07. Milad asked for screen sharing on iPhone (iOS 27), Android and Mac, started from a new choice in the Composer's plus menu. Research: [`docs/research/phone-screen-sharing.md`](../research/phone-screen-sharing.md). This adds to "Screen sight" and "Screen sight on a Paired Device"; it changes nothing they do when no share runs.

- **A Screen share is the person's, per Device and per Session.** "Share screen" in the Composer's plus menu starts one for that Session; the same row stops it while it runs. Argo never starts one by itself.
- **The system asks every time.** The share starts with the system's own consent: `SCContentSharingPicker` on iOS 27 and later, the MediaProjection dialog on Android, and the macOS content picker in the desktop App. This differs from screen sight's "no permission prompt": a whole phone or Mac screen across other apps is a larger reach than Argo's own window or a desktop the person already trusts, and App Review 2.5.14 and 5.1.2(i) ask for explicit consent and a visible sign.
- **A running share is its own consent.** While it runs, its frames answer `app.screenshot` even with the Screen sharing switch off. The switch still governs every capture made without a share.
- **Only the newest frame, only on the Device.** The capturer keeps one small frame in memory, at most 1,280 px on its long side, and replaces it with the next. A frame leaves the Device only as the answer to one capture request, over the existing Connection. Nothing streams to the Server, and nothing is stored, as for every capture above.
- **The Agent asks with the Operation it has.** The App tells the Server which Session it shares with (`screenSight.share`), and the Server forgets it when the Connection closes. `app.screenshot` with no `deviceId` from that Session's Agent or voice gets the share's newest frame first, else the Server Device's desktop as before. With a `deviceId`, a phone answers with its share while one runs, else its Argo window; a desktop App on a Paired Device answers only while it shares. `captured` names its `source`: `shared_screen`, `argo_window` or `desktop`.
- **Argo never stops it by itself.** Proposed, pending Milad's approval, 2026-12-08, at Milad's request: the 5-minute idle stop and the stop when its Conversation ends are removed. It stops only when the person stops it, or when the system ends it (the screen locks, the system's own control, or a system error).
- **A share the system ends says why.** Proposed, pending Milad's approval, 2026-12-08. The App tells the Server why the share ended (the person, or the system with the system's own reason). Unless the person stopped it in Argo, the Session's Feed gets one "Screen sharing stopped" Notice with that reason, and the next `app.screenshot` with no `deviceId` from that Session answers `not_available` with the reason, once, instead of silently returning the desktop. A share whose Connection closed answers the same way until the App reconnects and tells it again. A picture of the Server Device's desktop always names `source: desktop`.
- **iOS 27 and later only.** The ReplayKit broadcast extension that iOS 18 to 26 would need is deprecated at iOS 27 and is not built; the choice is hidden below 27. ADR-0029's floor of iOS 18 is unchanged for the rest of the App.
- **The person always sees it and can stop it.** How Argo shows a running share is a design still to choose; the system's own indicators (the Android status chip, the macOS menu bar) are not Argo's to draw.
- **Nothing runs unless sharing is on.** No capture code, timer or background mode is active while no share runs, so an idle Device spends nothing on it.


## Proposed: Grok voice, a second Conversation provider whose audio goes through the Engine

Proposed 2026-12-09, pending Milad's approval. Milad approved starting Grok voice as a second Conversation provider beside GPT-Live. GPT-Live stays the default and keeps working exactly as it does now. This changes "The App carries only sound" and "The voice and its language belong to the ChatGPT account" for providers other than GPT-Live. It changes nothing about GPT-Live.

xAI's realtime voice is one WebSocket that carries both audio and control. It has no endpoint that answers a WebRTC offer, and no documented way for a second socket to join a session. Its own WebRTC sample relays through a server. The App could open that socket itself, but then web, Electron, iOS and Android would each need a second audio connection with playback, interruption flushing, echo cancellation and device choice, and the App would have to forward control events to the Engine. Relaying in the Engine keeps the App's one WebRTC connection for every provider.

- **A Server has several Conversation providers, and the person chooses one.** The Engine keeps them in one list, and the first is the default. Settings › Conversation lists them all. The choice applies from the next Conversation; a running Conversation keeps its provider. A stored choice the Server no longer has falls back to the default. Built ahead of this amendment, since it changes no behaviour with one provider.
- **A provider with no peer endpoint relays audio through the Engine.** Its module answers the App's offer with a WebRTC peer of its own in the Engine and passes audio between that peer and the provider's socket. The audio passes through memory and is never written, logged or kept. When the person interrupts, the Engine drops the audio it has not played yet. GPT-Live keeps its direct path. On 2026-12-09 Milad accepted this relay.
- **The relay costs a hop.** On the home network it is negligible. A phone away from home sends its audio through the Mac over Tailscale, which adds about the phone-to-Mac round trip. That cost is measured before Grok voice leaves experimental.
- **Grok voice uses an xAI API key when the Server has one, and otherwise the person's Grok sign-in.** A non-empty `XAI_API_KEY` on the Server process is that key. Settings has no control for it. When the variable is missing or blank, Grok voice reads the sign-in Grok Build keeps, which is the path this proposal first described. It holds the credential it used in memory for one Conversation, and never writes, logs or passes it on. No other client's identity (ADR-0004). xAI does not document use of the sign-in, so Settings labels Grok voice experimental. A missing sign-in, a refused sign-in or a refused key shows as Grok voice being unavailable, never as a broken Session.
- **A provider without an account keeps its voice in Argo.** When `XAI_API_KEY` is set, Grok voice reads its built-in voices from `GET /v1/tts/voices`. When that variable is missing or blank, it offers the five names in xAI's speech-to-speech examples, and it does not ask the sign-in for the list. The Server stores the chosen voice under the provider's id. A stored language is sent as `language_hint` only for a code in xAI's documented set. Any other code, including `auto`, leaves detection automatic. GPT-Live's voice and language stay on the ChatGPT account.
- **The voice does no work itself.** Grok voice is given one function that hands the person's request to the Session's Agent. xAI's web search, X search and remote MCP tools stay off, so work goes to the Agent and is not billed by xAI.

Consequences:

- xAI bills the realtime API per minute, and with server-side turn detection a whole Conversation is billed, silence included. On 2026-12-09 Milad accepted that billing. A probe with Milad's sign-in suggested the sign-in carries the person's xAI team, so a Conversation that uses the sign-in may bill that team's API credits instead of a Grok subscription. A Conversation that uses `XAI_API_KEY` bills that key.
- xAI caps a session at 120 minutes. Grok voice closes the Conversation then and says why.
- The Engine answers the App with werift. werift is a WebRTC stack written in JavaScript, so this adds no native module and no Opus codec. `setLocalDescription` gathers host candidates before it resolves, and the answer SDP is complete. werift asks stun.l.google.com when `iceServers` is empty. The Engine sets `iceUseDefaultStunServer` to false, so the answer carries host candidates only, as the App's offer does. Grok voice follows xAI's WebRTC guide: PCM16 on an ordered data channel named `xai-voice`, not a media track. The guide skips the track because Opus-to-PCM conversion needs a native codec and cuts the audio. The session sets `audio/pcm` on input and output at the browser AudioContext sample rate, one of 8000, 16000, 22050, 24000, 32000, 44100, and 48000. Capture and playback use that same rate. Mic audio is base64 in `input_audio_buffer.append` and assistant audio is base64 in `response.output_audio.delta`, the default json transport. Nothing is sent until `session.updated`. GPT-Live keeps its media track.
- An iPhone has no AudioContext, so `modules/argo-pcm-voice` captures and plays the PCM natively, at 24000 Hz, on one AVAudioEngine with Apple's voice processing for echo cancellation. Its chunks travel on the same `xai-voice` channel as a browser's, so the Engine does not change. An App that sends no rate, such as an iPhone build from before this module or an Android build, is told it cannot carry Grok voice and where it can.

## Proposed: a Spoken answer can settle a Started Session's Input request

Proposed 2026-12-09, pending Milad's approval. Milad asked to allow or reject, by voice, a Permission request or an Elicitation of a Session the Conversation's Session started. Today a Spoken answer covers the Conversation's own Permission request, and a Started Session's request is answered on screen. This changes that sentence in "The voice watches the Sessions its Session started". The call's own Elicitation stays on screen. Sessions those Started Sessions themselves start stay unwatched. No Operation is added. Always-allow stays a click (ADR-0044).

- **One request is open.** While the Conversation's own Permission request waits, it is the open request, as today. Otherwise the open request is the oldest unanswered Permission request or Elicitation of a Session the Conversation's Session started. The voice asks about that one. A Spoken answer applies to it alone. Any other waiting request is spoken as waiting, and a yes or no leaves it waiting. When the open request settles, the voice asks about the next one. Only words heard after that new announcement can answer it.
- **The gates stay the ones a Spoken answer has today.** The hand-over is an utterance made only of answer words. It names a turn of the person's whose first words arrived after the announcement. That turn's final words arrive within about a second and read as an answer too. Any negation rejects. "Always" applies nothing. A request a click already settled can be named "Nothing was applied" for five seconds. Asking about a different request ends those five seconds, and the new announcement is the only target. A Spoken answer still waiting for the final words when the call ends applies nothing.
- **A stray yes from the television.** The microphone picks up the room. A "yes" inside a longer line, such as "yes, we'll be right back", is not an answer: the utterance has to be made only of answer words, and the turn's final words have to be an answer too. A "yes" whose turn began before the voice asked does not count. With several requests waiting, the yes can settle only the one the voice has asked about. What remains is a lone "yes" that the provider reports as the person's whole turn, beginning after that announcement, whose final words are that same "yes". Once the provider has called the audio the person's turn, Argo has no second recording that would separate the television from the person. The Conversation's own Permission request already accepts that case.
- **A Permission request uses the click's procedure.** Allow once and reject once go through `answerSessionPermissionBySpeech`. An Agent that offers no allow-once or reject option leaves the request on screen.
- **An Elicitation uses the click's procedure.** A spoken reject calls `answerSessionElicitation` with decline and no field values, the action Skip sends for a one-question form. A spoken allow calls it with accept when every required field already has a default, and the content is those defaults: what Submit sends when the person changes nothing. A form with no fields accepts empty content, as Submit does. When a field still needs a value the person would type or choose, the spoken allow applies nothing and the voice says to answer the form on screen.
- **The screen is unchanged.** The request cards stay as they are. The person can still click.

## Proposed: pick a Started Session's option by name, and say a waiting request once

Proposed 2026-12-10, pending Milad's approval. In a live Conversation a Started Session asked a question with two options (Claude's AskUserQuestion, which reaches Argo as an Elicitation). The voice could only say to answer it on screen. Milad's "yes" applied nothing. His "Rejected" was not read as an answer, because only "reject" was. Every reply the voice gave after that began "Nothing was allowed or rejected… still waiting", and the voice repeated it each time. This extends the proposal above. The call's own Elicitation stays on screen.

- **Past tenses are answer words.** "Allowed", "approved", "accepted", "permitted", "rejected", "denied", "refused", "declined" and "blocked" count like their present tenses. The other gates stay the same.
- **A question with options can be answered by an option's name.** A form qualifies when it has exactly one single-choice field with two or more options, and every other field is optional or has a default. The voice is told the option titles, in order, and asks the person which one. It never gets the values or the ids. A hand-over is a pick when every word in it that is not a filler ("the", "one", "go with", "please") belongs to exactly one option's title, ignoring an added "(Recommended)", or when it is only an ordinal ("the second one"). The gates of a Spoken answer still apply. The turn began after the announcement. Its final words arrive within about a second and are read the same way, and the pick in them is the one applied. The request still waits. Any negation means no pick. A pick goes through `answerSessionElicitation` with accept and the content Submit sends for that option, plus any defaults. A reject declines, as before. A "yes" picks nothing, and the voice asks which option.
- **The voice is told once that a request waits.** A reply to a request for work starts with "Nothing was allowed or rejected… still waiting" only when the person's words held an answer word or named part of an option, as in "Yes, and deploy the docs too". Other requests for work get the plain reply, since the voice was already told the request waits when it was announced.

## Proposed: a 60-second App reconnect grace and Server keep-awake during a Conversation

Proposed 2026-12-10, pending Milad's approval. Amends "A brief App reconnect keeps the Conversation" (2026-11-22) from 15 seconds to 60 seconds, and holds the Server Mac's idle-sleep assertion while a Conversation runs. Real cellular walks and Wi-Fi/cellular handovers over Tailscale DERP closed the App socket with `1006` and took longer than 15 seconds to re-establish while WebRTC audio stayed up; meanwhile the MacBook idle-slept between Turns during long Conversations, causing the supervisor's heartbeat timeout to `SIGTERM` the Engine on wake.

- **App reconnect grace is 60 seconds.** An explicit hang-up still ends the Conversation immediately. When the App Connection drops, the Engine holds the Conversation for 60 seconds while the App immediately probes and races all announced addresses on network-path change.
- **The Server Mac stays awake while a Conversation runs.** The Engine holds its idle-sleep assertion whenever a Conversation is active, even between Turns, and releases it when the Conversation ends and no Turn is running.

## The voice waits until the person has clearly finished their turn

Owner request, 2026-12-17. In a real Conversation the person spoke in long turns with pauses mid-sentence ("um"). GPT-Live ended their turn at each pause and filled it with "Mm-hmm", and Argo told the voice a Session-finished announcement, a Feed summary and the answer to an earlier request about a second later, so the voice started speaking while the person was still mid-thought. One sentence was split across two transcripts. Three gaps let it through: news was held only once the person's first words were transcribed, not from the moment GPT-Live opened their turn; the quiet after their turn was one second, shorter than a pause mid-sentence; and "urgent" words were never held at all. This amends "The voice waits for the person to finish speaking" and "Unsolicited results wait for the voice to finish speaking".

- **The person's turn holds from its start.** What the voice would be told waits from the moment the provider opens the person's turn, before any words arrive, until their turn ends and 2.5 seconds of quiet follow. A turn that never ends releases it after three seconds with no word from the person.
- **Urgent words wait for the person too.** The answer to the person's own request, a Permission request, a failed Turn, a failed Started Session and a Session or Agent waiting on the person no longer go out over the person. They still do not wait for the voice's own turn. Only what answers the voice's own call, its hand-over reply and a picture of the screen, is told at once.
- **The voice's turn is followed by the same quiet.** News that is not urgent waits for the voice's turn to end and 2.5 seconds of quiet after it, so the person can answer the voice first.
- **Stale news is not spoken.** Spoken news that is not urgent and has waited a minute is given to the voice as background, so it can answer if asked. The Feed keeps it.
- **The voice is told not to backchannel.** GPT-Live's turn detection cannot be set (above), so its instructions tell it to stay silent through a pause mid-sentence, never to fill one with "mm-hmm", "okay" or "sure", and to hand a request over only once the person has finished it. This is an instruction, not a guarantee.
