# Only human-typed text becomes a user message

[ADR-0044](0044-argo-is-driven-through-one-operation-registry-and-the-argo-cli.md) (owner, 2026-10-28) amends this: a Prompt has a sender, the user, another Session or a Plugin. The Feed stores the sender and draws a Session's or a Plugin's Prompt as "From ‹title›"; only the user's is the user's own message.

For ACP Sessions, the local submitted prompt is the human provenance boundary. Session persists that exact prompt as the Turn's first row before dispatch. ACP user-message echoes do not create another human row. Text arriving while idle remains Turn-null: the pinned SDK 1.7 baseline supplies no verified autonomous-start signal, so text alone cannot create a Turn (owner, 2026-10-09, Spec 0009 #349).

Agents put their own text into the user's side of the transcript: system reminders, slash-command echoes, hook output, local command output, and injected AGENTS.md or environment blocks. Paseo shows most of it as user text; Argo trusts the vendor's origin flag instead. Only text the vendor marks as human-typed becomes a `user_message`, shown as written.

The adapter maps each recognised wrapper to a typed Session update:

- A slash command becomes a `user_message` with the text `/name args`. It needs only the command name; the arguments can be absent.
- `!bash` input and its output become a `tool_call_update` of kind `execute`.
- Local command output and hook output become a `notice`.
- "[Request interrupted by user]" ends the Turn with the stop reason `cancelled`.
- A background task notification becomes a `task_update`.
- One compaction produces one `compaction_update`, from the vendor's compaction boundary.

The adapter drops system reminders, records that the vendor flags as meta or synthetic, and Codex's injected AGENTS.md, environment, and plugin blocks. It never removes text from inside tool output. The adapter drops a message type it does not map. A change that does not match the contract is rejected, logged and counted by the Feed (ADR 0015).

## Reviews under ADR-0061

Owner amendment, 2026-11-18 (#2373): [ADR-0061](0061-reviews-belong-to-the-engine-and-change-providers-own-remote-writes.md) adds Review as a fourth authenticated Prompt sender. The Engine records its Review identity and the Feed draws “From Review”. Reviewer instructions and Finding Fix Prompts use this sender. Agent-supplied JSON cannot claim it.

## Conversations under ADR-0064

Owner amendment, 2026-11-18: [ADR-0064](0064-a-conversation-belongs-to-the-server-and-speaks-for-one-session.md) adds the Conversation as a fifth authenticated Prompt sender. A voice model writes the Prompt from what the person said, so it is not the person's own message. Unlike every other sender's Prompt, it is stored and never drawn: the Feed shows what the person said and what the voice said as transcript rows instead. The person's spoken words are drawn as the person's, because the person said them; they are not a `user_message` and never reach the Agent as written.

## Delegated follow-through

Argo records a delegated result as a Prompt from its source Started Session. It adds the delivery receipt to the sender metadata so the Server can check revocation before dispatch. The source output remains data in that Prompt.

Proposed to be superseded, pending Milad's approval, by [Agents run Slash commands as typed](#agents-run-slash-commands-as-typed): a skill offer gives the person an explicit action in the destination Session. The confirmed native command has a skill sender with the offer ID, starter Session and originating Turn. This provenance comes from the App's authenticated action and the Server's stored offer.

## Agents run Slash commands as typed

Status: proposed, 2026-12-03, pending Milad's approval. Where this section conflicts with "Delegated follow-through" above, this section holds once approved.

An Agent that starts or prompts a Session may begin its Prompt with a native command, `/name args` or `$name`, and the destination Agent runs it as if the person had typed it, a skill only a person may invoke included. This would replace the skill offer above. A voice Conversation leaves no one at the keyboard to confirm an offer, so the repository's own workflow skills never ran in the Sessions an Agent started.

- The Prompt keeps its Session sender and is drawn as "From ‹title›"; it is not a `user_message`. It reaches the Agent as written, as the person's Composer sends it.
- Only the Agent's own Prompt carries the command. A delegated result or input, a Plugin, a Schedule and the Conversation's spoken request still cannot, because their text comes from elsewhere.
- Such a Prompt starts a Turn of its own: steered into a running Turn, the Agent would read it as text.
- `session.listSlashCommands` reads the commands, skills included, that the destination Agent reports through ACP `available_commands_update` for a Session, or last reported in a Project. Argo reads no skill folder itself; each Agent's harness decides what it loads.
- `session.offerSkill`, `session.confirmSkill` and their stored offers are removed. Stored Prompts keep their skill sender.
