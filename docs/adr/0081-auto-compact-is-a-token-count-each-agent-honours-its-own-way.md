# Auto-compact is one token count, which each Agent honours its own way

Each Agent compacts on its own at a point it chooses, and they configure it differently: Claude Code takes a token window (`CLAUDE_CODE_AUTO_COMPACT_WINDOW`, 100k and up), Codex takes a token limit in its `config.toml`, and other Agents may offer nothing. The owner wants one setting in the App that works on every Agent.

## Decision

- **Auto-compact** is one Server setting: a count of context tokens, or none to leave each Agent its own default. It is kept as a count, not a share of the window, so it means the same on every model; the smart zone is a count for the same reason.
- An Agent that takes a token count through its launch environment gets it there, so it compacts inside a Turn as well. Today that is Claude, at 100k tokens and up. The Agent's saved launch environment wins over it; a value in the person's shell profile does not.
- For every Agent, when a Turn ends and the Session's last reported context reached the count, the Engine queues the Agent's own `/compact` by the Compact button's route, so a Prompt the person sends meanwhile waits behind it. It does so only when the Agent offers `/compact`, the Turn ended normally and the Prompt queue is empty.
- A Session that compacted, by the person's Compact or by Auto-compact, and still reads at or above the count is not compacted again until it reads below it, so a count under what the Agent can reach never loops.
- A change reaches Agent processes started after it. A running process keeps the count it started with; the Engine's check reads the setting at each Turn's end.

## Considered options

- **A share of the window.** Rejected: a share moves with the model, and history distracts by its length, not by its share.
- **Write Codex's `model_auto_compact_token_limit` into `CODEX_HOME/config.toml`.** Rejected: that file is shared with the person's own `codex` program.
- **Only the Engine's check.** Rejected for Claude: it compacts only between Turns, and Claude can compact inside one.
