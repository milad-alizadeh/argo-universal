# Argo Universal

Argo for iOS, Android, web, and macOS: one Expo app, an Electron shell, and a local Server.

## Where things are written down

- Words: `GLOSSARY.md`. Use its terms in code, docs, and messages.
- Decisions: `docs/adr/` records why a decision was made. Ask before contradicting an ADR, and name it.
- Behavior: read the code and its tests. Update the tests when behavior changes.
- Specs: GitHub Issues, as transient briefs; never commit one. Build a spec as written; when it is unclear or wrong, stop and ask.
- Checks: several agents share one Mac, so run the test files you work on, then `pnpm verify` before you hand back. If Verify is queued behind other Checkouts, skip it and let CI run the full check. See `docs/agents/hooks.md` for local check instructions.
- Storybook: before authoring stories or testing UI components, read `docs/agents/storybook.md`.
- Appearance: a test-first or regression-test step covers behaviour and layout invariants only. How the UI looks is proved by before and after screenshots, not by a test (`docs/agents/storybook.md`, Tests).
- Designs: Storybook owns how built UI looks; Paper is for exploring a design before it is built, and its board is deleted once the design ships. Before drawing in Paper, read `docs/agents/paper.md`.
- Slow networks: to prove a channel or transport change over latency and limited bandwidth in a test, read `docs/agents/slow-network-tests.md`.
- Native channel tests: before changing the Swift or Kotlin record path in `apps/universal-app/modules/argo-channel`, or the Conversation levels in `apps/universal-app/modules/argo-conversation-levels`, read `docs/agents/native-channel-tests.md`.
- Profiling: before chasing a slow screen or adding a render-count test, read `docs/agents/profiling.md`.
- Remote testing: before testing the phone away from home or pairing over Tailscale, read `docs/agents/remote-testing.md`.
- Android emulator: before booting or driving an Android emulator, read `docs/agents/android-emulator.md`.

## Agent skills

### Issue tracker

GitHub Issues on this repo, via `gh`. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default names: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: the root `GLOSSARY.md` and `docs/adr/`. See `docs/agents/domain.md`.

## PR rules

- One round of agent reviews per PR; another only when the user explicitly asks. Follow-up fixes, conflict resolution and CI failures do not start one.
- Run the `code-review` skill before you open a PR. If you have not run it yet, run it first, fix the real findings, then raise the PR.
- That skill is `.agents/skills/code-review/SKILL.md`, with a Standards and a Spec axis, each in its own sub-agent. An Agent's bundled skill of the same name, such as Grok's, does not count, and neither does one pass that reviews both axes inline. If your sub-agent spawn is missing, refused or fails, run each axis as a Started Session (Argo's No spawn tool instruction).
- Apply `docs/agents/pr-evidence.md` to every PR: it says what proves the change, how to format it, and how to capture it. If a capture fails, stop and tell the user before opening the PR.
- Put all evidence in the PR body. Upload screenshots and recordings with `gh pr create --attach` or `gh pr edit --attach`. Never commit them.
- When GitHub's REST limit is spent (`gh api rate_limit` shows `core` at 0), carry on through GraphQL: `gh pr create`, `gh pr view`/`list --json`, `gh pr edit --body-file`, `gh api graphql`, and `git` for pushes. Never wait or poll for the reset; leave `--attach` uploads, `gh run` and REST `gh api` calls for a later Turn.

<!-- BEGIN:turborepo-agent-rules -->

# This is NOT the Turborepo you know

Turborepo configuration, task behavior, and CLI commands can vary between installed versions and may differ from your training data. Resolve the `turbo` package from this file's directory or relevant workspace; in monorepos, it may not be visible from the repository root. For example, run `node -p "require.resolve('turbo/package.json')"` from a workspace that depends on `turbo`.

Read `docs/README.md` inside that installed package first, then read the relevant pages from its `docs/` directory before changing Turborepo configuration or commands. Heed deprecation notices. These bundled docs match the installed package version and are available without network access.

This block is written and re-added by `turbo` before repository-scoped commands when an AI agent is detected. In the Turborepo source repository, its template is defined in `crates/turborepo-cli/src/cli/agent_guidance.rs`. Removing the managed block while updates are enabled means a later qualifying invocation will add it again. Set `"agentGuidance": false` in the root `turbo.json` or `turbo.jsonc` to opt out; this does not remove an existing block. Keep the block committed with your work to avoid an uncommitted change on the next agent invocation.
<!-- END:turborepo-agent-rules -->
