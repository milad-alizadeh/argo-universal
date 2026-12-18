# How AI apps show Tool calls, and how they colour Shell commands

Researched 2026-12-17. Question: how do the leading AI apps show an Agent's Tool call, MCP calls in particular, in the chat transcript, and how do they colour Shell commands and their output? Each part ends with what Argo should do.

Today Argo's expanded Tool call shows a "MCP tool" header and the raw `argo-<hash>: operation_run` name. Below that, Input and Output appear as raw JSON in code boxes that scroll sideways, followed by a plain "Failed" label.

Source code links are pinned to the commits read on that date: zed `856708cf`, codex `fb14bc4c`, cline `9989d143`, continue `5522c6f4`, goose `a01ae3bf`, vscode `97d8ab30`. The other repositories are linked at `HEAD`, so their line numbers may drift. "Secondary" marks a claim backed only by a forum or the press. "Unverified" means no primary source was found.

# Part 1: Tool call display

## What MCP says about naming

The [2025-11-25 Tools spec](https://modelcontextprotocol.io/specification/2025-11-25/server/tools) gives a tool a `name` (its "unique identifier") and an optional `title`, the "human-readable name of the tool for display purposes". It also has optional `icons` and `annotations`. Tool names use only `A-Z a-z 0-9 _ - .`, with no spaces, so they are not written for people to read.

The [schema](https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/schema/2025-11-25/schema.ts) sets the display order:

- `BaseMetadata.title` is "intended for UI and end-user contexts … easily understood, even by those unfamiliar with domain-specific terminology".
- "If not provided, the name should be used for display (except for Tool, where `annotations.title` should be given precedence over using `name`)."
- So the order is **`title` → `annotations.title` → `name`**.
- `ToolAnnotations` also has `readOnlyHint`, `destructiveHint`, `idempotentHint` and `openWorldHint`. Clients "MUST consider tool annotations to be untrusted unless they come from trusted servers".

The same page says clients SHOULD "insert clear visual indicators when tools are invoked" and SHOULD "show tool inputs to the user before calling the server". It separates **protocol errors** (JSON-RPC `error`) from **tool execution errors** (`isError: true` in the result). A result can carry `structuredContent` that matches an `outputSchema`, alongside a text copy.

Two host directories require a title:

- **Claude:** its directory requires a `title` on every tool, plus `readOnlyHint` or `destructiveHint` ([review criteria](https://claude.com/docs/connectors/building/review-criteria.md)).
- **OpenAI:** each tool needs "an action-oriented name and human-readable title", for example `list_projects` titled "List projects" ([Apps SDK](https://developers.openai.com/apps-sdk/build/mcp-server)).

## Products

### Claude (claude.ai, desktop, Claude Code)

- **Naming.** Claude Code [changelog](https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md) 2.1.295: the pending-permission status in claude.ai, the desktop app and Remote Control now names an MCP tool "by its server and readable name instead of its `mcp__server__tool` identifier". Tool titles and annotations appear in the `/mcp` view (1.0.44).
- **Collapse.** In Claude Code, MCP calls collapse by default into a grouped line such as "`Called slack 3 times`". Ctrl+O expands them ([interactive mode](https://code.claude.com/docs/en/interactive-mode)). No "ctrl+o to expand" hint appears when the output already fits (2.1.154).
- **Tense.** Running calls use the present tense, finished ones the past: "Reading" / "Read", "Searching for" / "Searched for" (2.1.20). The current file or pattern shows under the summary while it runs (2.1.45). A live elapsed-time counter appears (2.1.210), and MCP progress notifications render in the collapsed view (2.1.153).
- **Failure.** Failures are stated in words. A failed call in a group shows "· 1 failed". A rejected call shows "Not run · rejected" (2.1.323, 2.1.326). A stopped MCP call "says no result was recorded and shows its input" (2.1.323). Lines no longer read "Ran" or "Called" while still waiting for permission (2.1.326). Blocked calls no longer read as though they ran (2.1.314).
- **Arguments.** The VS Code extension added a "Request" control to MCP rows "that shows what Claude asked the server" (2.1.336).
- **Size limits.** The transcript warns above 10k tokens of output. Output is capped at 25k tokens by default. Text results over 50k characters are saved to a file ([MCP docs](https://code.claude.com/docs/en/mcp)).
- **Unverified:** no official page or screenshot describes the claude.ai in-chat tool row.

### ChatGPT (apps, connectors, developer mode)

- **Status strings.** The server can supply its own status text: `_meta["openai/toolInvocation/invoking"]` while the tool runs and `invoked` when it finishes, each 64 characters or fewer ([Apps SDK reference](https://developers.openai.com/apps-sdk/reference)).
- **Hints.** They "only influence how ChatGPT or Codex frames the tool call to the user". A destructive tool makes the host ask for approval first.
- **Developer mode.** "For each tool call, expand the tool call details. Full JSON contents of the tool input and output are available" ([developer mode](https://developers.openai.com/api/docs/guides/developer-mode)). The raw JSON is a developer view behind an expander.

### OpenAI Codex CLI

- **Row format.** A header reads "Calling" while running and "Called" when done, followed by `server.tool(<compact JSON args>)`. The names are in the accent colour and the arguments are dim ([mcp.rs](https://github.com/openai/codex/blob/fb14bc4c0c2b1efced20db43222b42a312b6ad16/codex-rs/tui/src/history_cell/mcp.rs#L174-L260)).
- **Arguments.** They stay on one line. If they don't fit, they move to a `└` line and wrap; nothing scrolls sideways.
- **Output.** It is limited to 3 preview rows, followed by `+N lines (⌃t to view transcript)` ([tool_output.rs](https://github.com/openai/codex/blob/fb14bc4c0c2b1efced20db43222b42a312b6ad16/codex-rs/tui/src/tool_output.rs#L20-L21)). A text stand-in for a screenshot is in [this snapshot](https://github.com/openai/codex/blob/fb14bc4c0c2b1efced20db43222b42a312b6ad16/codex-rs/tui/src/history_cell/snapshots/codex_tui__history_cell__mcp__tests__mcp_preview_shares_one_limit_across_blocks_and_preserves_transcript.snap).
- **Status.** The bullet is green when the call succeeds, red on an error or `isError`, and animated while running. An error prints as `Error: …`. An interrupted call is marked failed.
- **Codex app and IDE extension:** unverified. No official page describes the row. Approval follows `default_tools_approval_mode`, which can be set to `writes` ([MCP docs](https://learn.chatgpt.com/docs/extend/mcp?surface=cli)).

### VS Code Copilot Chat

- **Title.** VS Code uses `annotations.title || title || name`, so it reads the MCP title. Its labels are "Running {0}", "Ran {0}" and "Run {0}", and the latter goes on the confirmation. A `<small>` origin line reads "{label} (MCP Server)" ([mcpLanguageModelToolContribution.ts](https://github.com/microsoft/vscode/blob/97d8ab30007122ade49feb8e42358476ef83f880/src/vs/workbench/contrib/mcp/common/mcpLanguageModelToolContribution.ts#L229-L251)).
- **Input and Output.** Each is a Monaco block of pretty JSON with `maxHeightInLines: 13` and `wordWrap: 'on'`, and the toolbar is hidden ([chatInputOutputMarkdownProgressPart.ts](https://github.com/microsoft/vscode/blob/97d8ab30007122ade49feb8e42358476ef83f880/src/vs/workbench/contrib/chat/browser/widget/chatContentParts/toolInvocationParts/chatInputOutputMarkdownProgressPart.ts#L74-L89)).
- **Collapse.** Collapsed by default, and the state is remembered per call.
- **Status.** A spinner with a shimmer while running, and an error icon when the call fails. A check appears only with the accessibility setting on ([chatToolInputOutputContentPart.ts](https://github.com/microsoft/vscode/blob/97d8ab30007122ade49feb8e42358476ef83f880/src/vs/workbench/contrib/chat/browser/widget/chatContentParts/chatToolInputOutputContentPart.ts#L138-L162)).
- **Approval.** Calls with `readOnlyHint` skip confirmation.

### Zed agent panel

- **Title.** The title is the Agent's `label`, in muted markdown beside a kind icon. Zed's own Agent writes ``Run MCP tool `name` ``, inlining a single string argument cut at 120 characters ([context_server_registry.rs](https://github.com/zed-industries/zed/blob/856708cfac338492c57521653b22585a462ccdc1/crates/agent/src/tools/context_server_registry.rs#L468-L480)). It does not read the MCP title and does not show the server.
- **Arguments.** A "Raw Input:" section holds a ```` ```json ```` fence, followed by "Output:" ([acp_thread.rs](https://github.com/zed-industries/zed/blob/856708cfac338492c57521653b22585a462ccdc1/crates/acp_thread/src/acp_thread.rs#L9077-L9098)).
- **Collapse.** Collapsed by default, and opened automatically only while waiting for approval. The chevron shows only on hover, and a full-width button at the bottom collapses the call again ([entry_view_state.rs](https://github.com/zed-industries/zed/blob/856708cfac338492c57521653b22585a462ccdc1/crates/agent_ui/src/entry_view_state.rs#L96-L116)).
- **Failure.** Shown only by a red ✕ icon, with no text label.
- **Running.** A red "Stop Tool Call" button is shown instead of a row spinner ([thread_view.rs](https://github.com/zed-industries/zed/blob/856708cfac338492c57521653b22585a462ccdc1/crates/agent_ui/src/conversation_view/thread_view.rs#L10522-L10620)).

### Cursor

- **Docs.** By default the Agent asks before an MCP call. You can expand the arguments before approving, and the response shows in chat with expandable arguments and response. Cursor's docs now redirect to [docs.grok.com](https://docs.grok.com/build/agents-window/mcp). Images returned by tools are attached to the chat ([0.49](https://cursor.com/changelog/0-49)).
- **Secondary.** In 3.10–3.15 the approval card showed only "running execute_sql in supabase", with no arrow to expand the arguments ([forum](https://forum.cursor.com/t/can-not-see-call-args-in-mcp-tool-calls/165328); screenshots [1](https://us1.discourse-cdn.com/cursor1/original/3X/9/2/92ab3faeb8b606c89a96f91ccf012cfe0ad0e743.png), [2](https://us1.discourse-cdn.com/cursor1/original/3X/7/0/707a6aac031475679902f7620cba5fdab2bc9566.png)). Note the title format: the tool and then "in" the server.

### Warp

- **Rows.** "Most render as a one-line status row with a state glyph and a label describing the action, like 'reading a file'" ([agent conversations](https://docs.warp.dev/agents/cli/agent-conversations/)).
- **Collapse.** Diffs stay open while waiting for approval and collapse to their headers once applied. "An approval card replaces the tool call's input."
- **MCP.** The docs say nothing specific about how an MCP call renders.

### Linear agents

- **Action activities.** An `action` activity has `action`, `parameter` and an optional `result` (Markdown). An example is "Searching" / "Searched" + "San Francisco Weather" + "12°C, mostly clear" ([agent interaction](https://linear.app/developers/agent-interaction); [screenshot](https://webassets.linear.app/images/ornj730p/production/0c5bc5681df359df62ea9520ff05403eafa4f020-2114x306.png)). The title is a verb plus its object, with no tool name.
- **Errors.** Errors are a separate `error` activity. An ephemeral action is replaced by the next activity.

### Raycast, v0, Perplexity

- **Raycast.** 1.101.0 added a "Show Tool Call Info" switch to "view arguments and output for all tool calls in the chat", so these details are hidden by default ([changelog](https://www.raycast.com/changelog/macos-v1); [image](https://releases.raycast.com/user-attachments/489bb49c-4671-43a2-a112-6666515ccac6)).
- **v0** ([MCP docs](https://v0.app/docs/MCP.md)) and **Perplexity** ([MCP help](https://www.perplexity.ai/help-center/en/articles/11502712-local-and-remote-mcps-for-perplexity)) document approval modes only. Neither says how a call renders.

### Open-source agents and chat UIs

| Product | Title | Server | Arguments | Output, long values | Failure | Running | Default |
|---|---|---|---|---|---|---|---|
| [Goose](https://github.com/block/goose/blob/a01ae3bfea981d41203661bf0b06c0e9440e2ad5/ui/desktop/src/components/ToolCallWithResponse.tsx#L495-L513) | Tool name in Title Case + first argument `key: value`, cut at 80 characters | Tooltip only | [Key-value rows](https://github.com/block/goose/blob/a01ae3bfea981d41203661bf0b06c0e9440e2ad5/ui/desktop/src/components/ToolCallArguments.tsx#L29-L66). Values over 60 characters show their first line, with a per-key expander; they wrap when open | `pre-wrap`, no cap | [Red dot](https://github.com/block/goose/blob/a01ae3bfea981d41203661bf0b06c0e9440e2ad5/ui/desktop/src/components/ToolCallStatusIndicator.tsx#L25-L34) | Pulsing yellow dot | Collapsed |
| [LibreChat](https://github.com/danny-avila/LibreChat/blob/HEAD/packages/chat/src/components/parts/ToolCall.tsx) | "Running X" / "Ran X" / "Failed: X", raw name | Subtitle "in {server}" + server icon | Up to 8 scalars become key-value chips; values cut at 200 characters | Output first, `max-h` 300px, wraps, hover Copy | Red "· failed" + first error line; [failed card opens itself](https://github.com/danny-avila/LibreChat/blob/HEAD/packages/chat/src/components/parts/ToolCallInfo.tsx) | Shimmer + timer | Depends on context; "Parameters" nested and closed |
| [Open WebUI](https://github.com/open-webui/open-webui/blob/HEAD/src/lib/components/common/ToolCallDisplay.svelte) | "Executing X…" / "View Result from X", raw `server_tool` | Raw prefix | Key-value rows for an object | JSON scrolls sideways; strings wrap, "Show all (N characters)" after 10k | ✕ + red monospace | Shimmer | Collapsed |
| [assistant-ui](https://github.com/assistant-ui/assistant-ui/blob/HEAD/packages/ui/src/components/react/assistant-ui/elements/tool-fallback.aui.tsx) | "Running tool: **x**" / "Used tool" / "Failed tool" | None | Raw text, wraps | JSON `pre`, wraps, no cap | ✕ + "Failed", no red | Spinner + shimmer + elapsed chip | Collapsed; opens for approval |
| [AI Elements Tool](https://github.com/vercel/ai-elements/blob/HEAD/packages/elements/src/tool.tsx) ([docs](https://ai-sdk.dev/elements/components/tool)) | `title ?? toolName` + status badge | None | "Parameters" JSON code block | JSON code block, scrolls sideways | Red "Error" badge + tinted block | "Pending" / "Running" badges | Closed |
| [LobeChat](https://github.com/lobehub/lobe-chat/blob/HEAD/src/features/Conversation/Messages/AssistantGroup/Tool/Detail/Arguments/index.tsx) | Translated action label + argument keyword | Plugin title | Key-value list, copy per value; YAML fallback with a wrap toggle | n/a | Red ✕ | Shiny text | n/a |
| [Cline](https://github.com/cline/cline/blob/9989d14323e87ca176c90916100e9437751b9129/apps/vscode/webview-ui/src/components/chat/ChatRow.tsx#L327-L339) | "Cline wants to use a tool on the `server` MCP server" + raw name | Named in code | "ARGUMENTS" JSON, open, scrolls sideways | [Response box](https://github.com/cline/cline/blob/9989d14323e87ca176c90916100e9437751b9129/apps/vscode/webview-ui/src/components/mcp/chat-display/McpResponseDisplay.tsx#L47-L96), open by default, plain / markdown / rich | Error colour | Progress indicator | Open |
| [Continue](https://github.com/continuedev/continue/blob/5522c6f44ca0ac3528b37244818fbfa39b5af470/gui/src/pages/gui/ToolCallDiv/ToolCallStatusMessage.tsx) | "Continue used the X tool" sentence | `server tool` | Not shown | Opens in the editor | [Red ✕](https://github.com/continuedev/continue/blob/5522c6f44ca0ac3528b37244818fbfa39b5af470/gui/src/pages/gui/ToolCallDiv/utils.tsx#L70-L83) | Spinner | n/a |
| [MCP Inspector](https://github.com/modelcontextprotocol/inspector/blob/HEAD/clients/web/src/utils/toolUtils.ts) | `title ?? name`, raw name underneath | n/a | "Arguments" JSON, collapsed, max 200px | Results panel; `isError` shows a red ["Tool Error" alert](https://github.com/modelcontextprotocol/inspector/blob/HEAD/clients/web/src/components/groups/ToolResultPanel/ToolResultPanel.tsx); [annotation badges](https://github.com/modelcontextprotocol/inspector/blob/HEAD/clients/web/src/components/elements/AnnotationBadge/AnnotationBadge.tsx) | Red alert | Progress | n/a |

## Patterns for Argo, most widely adopted first

1. **Collapsed by default, one line per call.** Almost all of them do this: VS Code, Zed, Claude Code, Goose, Open WebUI, assistant-ui, AI Elements, Raycast and ChatGPT developer mode. The exceptions are an approval wait (Zed, assistant-ui, Warp) and, in LibreChat, a failure: both open the call automatically. Argo should keep its collapsible row and open it automatically when it fails or needs approval.
2. **A human title with a status verb.** Use "Running X" / "Ran X" (VS Code, LibreChat), "Calling" / "Called" (Codex, Claude Code), or Linear's "Searching" / "Searched", or ChatGPT's server-supplied invoking/invoked strings. For Argo's own tools, the title should be the Operation's name ("Lease Simulator"), never `operation_run`. For other MCP tools, follow the spec order `title` → `annotations.title` → `name`. Only VS Code and the Inspector read the MCP title today, and every app that ignores it shows a raw identifier.
3. **Status icon and colour, backed by words.** The icons are a spinner or shimmer while running (VS Code, assistant-ui, LibreChat, Open WebUI), a red ✕ or red dot on failure (nearly all), and a quiet or absent check on success (VS Code hides it). WCAG 1.4.1 rules out colour alone, so pair the red with "Failed" (LibreChat "· failed", Claude Code "· 1 failed", assistant-ui "Failed"). Keep "Not run", rejected and cancelled visually separate from failed (Claude Code 2.1.323, assistant-ui's strikethrough "Cancelled").
4. **A short argument summary in the title row.** Goose shows its first argument, cut at 80 characters. Zed inlines a single string argument, cut at 120. Codex shows compact arguments, LobeChat a keyword and Linear a `parameter`. For Argo, show the one or two most telling arguments as a muted subtitle, for example "Lease Simulator · iPhone 16".
5. **Arguments as key-value rows, with JSON as the fallback.** LibreChat, Open WebUI, Goose and LobeChat render a flat object as `key  value` rows. Nested values become inline JSON or an expandable value. The JSON-only apps (VS Code, Zed, AI Elements, Cline) are the ones that look like Argo does today.
6. **Wrap, don't scroll sideways.** VS Code (`wordWrap: 'on'`), Codex, assistant-ui, LibreChat, Goose and Open WebUI strings all wrap. Sideways scrolling survives only in JSON-only blocks (AI Elements, Open WebUI JSON, Cline).
7. **Truncate long values and give a way to see the rest.** Examples: VS Code's 13 lines, Codex's 3 rows and "+N lines", LibreChat's 300px panel with values cut at 200 characters, Goose's 60-character value preview with an expander, and Open WebUI's "Show all (N characters)". Argo should cap each value at a few lines with "Show more", and cap the output block's height.
8. **Errors as readable text, not JSON.** Show the first error line in the collapsed row (LibreChat) and the message in red or tinted text when open (Open WebUI, AI Elements, Inspector's "Tool Error"). Put the raw detail behind "Details" (LibreChat). Treat `isError: true` and protocol errors the same way in the UI, as the Inspector does with its two panels.
9. **Show the server, quietly.** LibreChat uses an "in {server}" subtitle, VS Code a small "(MCP Server)" line, and Cursor "in supabase". Claude Code now shows the server and the readable name instead of `mcp__server__tool`. Argo's own tools show a quiet "Argo" in that place, never the scoped server id. Other servers get the same quiet text with their configured name, never `argo-<hash>`.
10. **Copy the raw JSON on demand.** Only LibreChat (hover Copy on output) and LobeChat (copy per value) offer it. VS Code hides the copy toolbar, and ChatGPT keeps full JSON for developer mode. Put a quiet "Copy JSON" action in the expanded row's menu rather than making JSON the default view.
11. **Elapsed time** while running and after the call ends (Claude Code 2.1.210, assistant-ui, LibreChat): cheap, and it answers "is it stuck?"

# Part 2: Shell command colouring

Argo's Shell blocks colour keywords, variables, flags and strings, and the user finds them hard to read. This part first records Argo's colours today, then covers how other apps colour a command and its output.

## Argo before the redesign

This section records the colouring the redesign replaces. After it, a Shell block colours only each command's name, in the syntax `function` colour; its output preview is plain muted text, and the full-log sheet keeps the output marks below.

A Shell block colours the command as bash with Prism, and colours words in the output by pattern. Two sources define it.

**The command.** `shellRuns` and `commandRuns` in `packages/client/src/lib/product/shell-runs.ts` split the command into runs:

- A muted `$ ` prompt comes first.
- The command is tokenised by Prism's `bash` grammar (`packages/kit/src/primitives/content/code/code-highlight/grammars.ts`).
- An inline program, such as `node -e '…'`, is tokenised in its own language between its quotes (`embedded-code`).

`prism-token-types.ts` maps Prism's token names onto six syntax types. `packages/kit/src/code-text/syntax-run.tsx` gives each type a class. The values come from `tooling/uniwind/theme.css` (lines ~598 and ~820):

| Syntax type | Prism tokens that reach it in bash | Light | Dark |
|---|---|---|---|
| keyword | `keyword` (`if`, `for`, `do`), `boolean` | `rose-600` | `rose-400` |
| function | `function` (known commands: `git`, `ls`, `cat`, …) | `violet-600` | `violet-400` |
| string | `string` (quoted args) | `sky-900` | `sky-300` |
| constant | `variable` (`$HOME`), `parameter` (`--flag`), `number` | `blue-700` | `blue-400` |
| type | `builtin` (`cd`, `echo`, `export`) | `orange-700` | `orange-400` |
| comment | `comment`, `shebang` (also italic) | `neutral-500` | `neutral-400` |

Everything else stays `foreground`: operators, pipes, redirects and unknown command names. A typical one-liner therefore mixes up to five hues: a violet command, blue flags, sky strings, an orange `cd` and a rose keyword such as `for`. The same six tokens colour every code fence, diff and tool output in the app, so the Shell block borrows a palette meant for source code.

**The output.** `shell-output-marks.ts` colours matching words in otherwise plain output with Text tones (`packages/kit/src/primitives/content/text/text-tone.ts`, tokens in `theme.css`):

| Match | Tone | Light | Dark |
|---|---|---|---|
| URLs | `info` | `blue-600` | `blue-400` |
| File paths | `done` | `violet-600` | `violet-400` |
| `error`, `failed`, `fatal`, `panic`, … | `danger` | `red-700` | `red-400` |
| `warning`, `deprecated` | `warning` | `amber-700` | `amber-500` |
| `✓`, `passed`, `succeeded` | `success` | `green-600` | `emerald-500` |

So a test run's output can add blue, violet, red, amber and green on top of the command's five hues. Paths take the same violet as the command name, which suggests a link between them that isn't there.

## Products

### Claude Code

- **Themes.** The theme tokens are few and semantic: `text`, `inactive`, `subtle`, `success`, `error`, `bashBorder` and `bashMessageBackgroundColor` ([custom theme](https://code.claude.com/docs/en/terminal-config.md#create-a-custom-theme)). There is an "Auto (match terminal)" light or dark option.
- **Syntax highlighting.** It can be turned off with Ctrl+T in `/theme`, and applies to code blocks in replies ([interactive mode](https://code.claude.com/docs/en/interactive-mode.md)).
- **Restraint, in the [changelog](https://github.com/anthropics/claude-code/blob/f5300869cdb582adbe3f5560ff27ce25c99fc965/CHANGELOG.md):**
  - 2.1.280: code blocks with no language are now "colored like inline code, so commands stand out", in one colour, not token colours.
  - 2.1.325: a command only the user can run now shows "a dim line" instead of a red error.
  - 2.1.296: a call that wasn't run shows "a dim 'Not run' row instead of a red error". Red is kept for real failures.
  - 2.1.348 and 2.1.326: contrast fixes for gray text and for light-theme keywords.
- **Unverified:** that the Bash call itself shows an untokenised command with its output dim under `⎿`.

### OpenAI Codex CLI

- **Command.** The command is fully highlighted. It uses syntect bash grammars with Catppuccin Latte in light mode and Mocha in dark, and falls back to plain text for any token over 256 bytes ([highlight.rs](https://github.com/openai/codex/blob/fb14bc4c0c2b1efced20db43222b42a312b6ad16/codex-rs/tui/src/render/highlight.rs#L209-L216)).
- **Output.** All output is dimmed, though the program's own ANSI colours are kept ([render.rs](https://github.com/openai/codex/blob/fb14bc4c0c2b1efced20db43222b42a312b6ad16/codex-rs/tui/src/exec_cell/render.rs#L186-L192)).
- **Status.**
  - It sits on the bullet: green for exit 0, red otherwise, followed by "Ran" and the command, with no `$` ([render.rs](https://github.com/openai/codex/blob/fb14bc4c0c2b1efced20db43222b42a312b6ad16/codex-rs/tui/src/exec_cell/render.rs#L515-L536)).
  - A non-zero exit shows " (exit N)" in red.
  - A search that exits 1 (no matches) shows the same suffix in dim, not red (#L465-L486).
- **[Style guide](https://github.com/openai/codex/blob/fb14bc4c0c2b1efced20db43222b42a312b6ad16/codex-rs/tui/styles.md):**
  - "Most of the time, just use the default foreground color."
  - Green is for success, red for errors and magenta for Codex.
  - Avoid blue and yellow.
  - Avoid "unchecked custom foreground colors".

### Zed

- **Command.** It renders in a fenced block with no language, so it is not token-highlighted, in a 12px buffer font ([thread_view.rs](https://github.com/zed-industries/zed/blob/856708cfac338492c57521653b22585a462ccdc1/crates/agent_ui/src/conversation_view/thread_view.rs#L9690-L9750), [terminal_tool.rs](https://github.com/zed-industries/zed/blob/856708cfac338492c57521653b22585a462ccdc1/crates/agent/src/tools/terminal_tool.rs#L989)).
- **Header.** The working directory and elapsed time are muted. A failure shows a red ✕ whose tooltip reads "Exited with code N" ([terminal_tool_header.rs](https://github.com/zed-industries/zed/blob/856708cfac338492c57521653b22585a462ccdc1/crates/agent_ui/src/ui/terminal_tool_header.rs#L150-L245)). A failed card gets a dashed border, not a fill.

### Cursor

Cursor documents how the Agent runs commands (Auto-Run: sandbox, ask every time, or run everything), not how it colours them ([terminal docs](https://cursor.com/docs/agent/tools/terminal)). Its forum shows the drift: commands were once drawn in a full code editor widget with syntax highlighting, which users reported gone from 2.4–2.5 ([shell colours gone](https://forum.cursor.com/t/cursor-2-5-why-shell-command-colors-are-gone/152144)), and the agent terminal does not render ANSI colours ([colours not working](https://forum.cursor.com/t/colors-not-working-on-agent-terminal/153088)). These are user reports, not a stated design; they show that the card's status and actions, not token colour, carry the command card.

### Warp

"Blocks that quit with a non-zero exit code have a red background and red sidebar." A block groups a command with its output ([block basics](https://docs.warp.dev/terminal/blocks/block-basics)). Failure is shown on the block, not on the tokens.

### VS Code integrated terminal

- **Decorations.** Shell integration draws a circle in the gutter: "Blue circles appear next to successful commands, red circles with crosses appear next to failed commands" ([shell integration](https://github.com/microsoft/vscode-docs/blob/0f8c8340ba4c3cfeee0946b69cc1eae0b6f192bc/docs/terminal/shell-integration.md#L133-L143)).
- **Colours** ([terminalColorRegistry.ts](https://github.com/microsoft/vscode/blob/97d8ab30007122ade49feb8e42358476ef83f880/src/vs/workbench/contrib/terminal/common/terminalColorRegistry.ts#L40-L57)):

  | Decoration | Dark | Light |
  |---|---|---|
  | Success | #1B81A8 | #2090D3 |
  | Error | #F14C4C | #E51400 |
  | Default | #ffffff40 | #00000040 |

- **Contrast.** `terminal.integrated.minimumContrastRatio` defaults to **4.5** ("WCAG AA"). It changes each cell's foreground until that ratio is met ([terminalConfiguration.ts](https://github.com/microsoft/vscode/blob/97d8ab30007122ade49feb8e42358476ef83f880/src/vs/workbench/contrib/terminal/common/terminalConfiguration.ts#L241-L244); [appearance docs](https://code.visualstudio.com/docs/terminal/appearance)).

### GitHub

- **`console` code blocks.** ```` ```console ```` maps to ShellSession ([linguist](https://github.com/github-linguist/linguist/blob/ebda35ed17a8c60935e25f0a9845507b1417e479/lib/linguist/languages.yml#L7801-L7812)). Its [grammar](https://github.com/atom/language-shellscript/blob/35dc1aa1371ab75ece08fd0837330eb62e1f9da9/grammars/shell-session.cson) treats the prompt (`$ # % > ❯ ➜`) as punctuation, highlights only the command after it, and gives every output line no token colours. ```` ```sh ```` highlights everything.
- **Actions.** `::error`, `::warning` and `::notice` print a message and create an annotation, and `::group` makes a foldable group ([workflow commands](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-commands)). Unverified: the log viewer's red `##[error]` styling.

### iTerm2

The [colour preferences](https://iterm2.com/documentation-preferences-profiles-colors.html) offer:

- "Minimum Contrast", which moves text that is too close to its background towards black or white.
- An option to use the bright ANSI colours for bold text.
- Separate colours for light and dark mode in a single profile.

### Accessibility rules

- **[WCAG 1.4.3](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html):** text needs at least 4.5:1 contrast, or 3:1 when large. This covers every token colour and dimmed output, in both themes.
- **[WCAG 1.4.11](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html):** status dots, borders and icons need 3:1.
- **[WCAG 1.4.1](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html):** colour must not be the only way to show meaning, so a red exit status also needs an icon or "exit N".

## Patterns

1. **Status goes on the frame, not the text.** Codex uses its bullet, Zed a ✕ and dashed border, Warp a sidebar and background, VS Code a gutter circle. None of them recolours the output to show failure.
2. **Output is quieter than the command.** Codex dims all output. GitHub `console` gives output no tokens. Claude Code dims output (unverified).
3. **Token highlighting of the command is split, and the calm apps skip it.** Zed and Claude Code use one colour for the command, and GitHub highlights only after the `$`. Codex is the outlier with full Catppuccin highlighting.
4. **Red only for real failure.** Codex dims "no matches", and Claude Code moved expected non-runs from red to dim.
5. **Small semantic palettes**, with separate light and dark values: Codex's default, green, red and magenta, Claude Code's five tokens, VS Code's decoration colours.
6. **Contrast is enforced at 4.5:1**, by VS Code, iTerm2 and Codex's `readable_color_on`.

## Options for Argo

- **A. Monochrome with a dimmed `$`.** The command is in the default foreground. The `$` prompt and the output are in the secondary text colour (still at least 4.5:1). Status is a ✕ icon with "exit N" in the error colour. Closest to Zed and GitHub `console`, and the calmest.
- **B. Command name accented.** As A, except the first word of each command, after `$`, `&&`, `|` or `;`, gets one accent colour. Flags, strings and variables stay in the default colour. This keeps commands easy to scan in a long pipeline, at the cost of a small tokenizer. Closest to Claude Code's "coloured like inline code" and GitHub's prompt-aware highlighting.
- **C. Colour only for errors.** Everything is monochrome, including the `$`. The only colour is the error colour on the failure marker and on stderr lines when they are known separately. This is the strictest version, but a successful block has no visual anchor.

**Decision.** The user chose B. The recommendation below was written before that choice and is kept as researched.

**Recommendation: A, then B if A tests flat.** A takes the colour from every token, which addresses the complaint directly. It follows the frame-not-tokens pattern that Zed, Warp, VS Code and Codex share, and its one secondary colour is easy to keep at 4.5:1 in both themes. Mark exit status on the block's frame: an icon plus "exit N", with red only for a real non-zero exit. If people then struggle to find the command in long one-liners, add B's single accent on the command name.
