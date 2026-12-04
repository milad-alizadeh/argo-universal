# Hooks

Claude Code and Codex run one script, `tools/agent-hooks.mts`, from `.claude/settings.json` and `.codex/hooks.json`, in two modes: `after-edit` and `before-stop`. Hooks give early feedback only; the required CI check is the gate.

If the stop hook reports a problem, reread the changed files before editing. The hook may have formatted them.

## Verify

Run the relevant test files, then `pnpm verify`. For a stacked branch without a PR, use `pnpm verify --base <lower-branch>`.

If `pnpm verify` reports that it is waiting for a slot, or the 1-minute load is above 100, do not wait for it. Run the test files you changed and `pnpm quality:lint`, then push, open the PR and let CI be the full check. Say in the PR body that local Verify was skipped because the Mac was busy.

Rerun a test alone if the shared Mac times out a worker or kills a Plugin host. Record the rerun result in the PR. Run `pnpm quality` locally only when the owner asks because it holds the browser suite lock.

On Macs with at least 18 logical cores, local Verify runs share two slots across Checkouts and run at background priority. A waiting run reports its wait before it starts the static checks. CI and smaller Macs run without the local admission policy. Cancel the whole command or process group when stopping a run. Killing its Node process alone releases the slot while its child checks can continue.

Read `tools/verify.mts` and its tests for verification behavior. The CI workflows declare the checks that run on GitHub.

## Measuring verification and PR time

From the repository, run `python3 -B tools/pr-latency.py --since <rollout-time-in-UTC>` to measure the first 100 local browser requests and the first 100 PRs merged to main after rollout. Use the same timestamp on each run. Targets are a browser queue p90 below five minutes and a median open-to-merge below 70 minutes. Incomplete requests appear separately. Compare browser waits at the same number of outstanding requests (0, 1, 2–3, or 4+) and PR times at the same change size (up to 4, 5–15, or 16+ files). Failed-attempt links include failures followed by a successful rerun before merge. For each failure, check whether the failing test was deferred locally or caught a later revision.

Keep a mergeable PR on its tested revision. Update its base when resolving a conflict or when the change needs something newly merged.

## Trust

- Claude Code: accept the workspace trust prompt for the folder.
- Codex: trust the project's `.codex/` folder, then approve both hooks in `/hooks`. Approval is by the hash of the hook entry, so an edit to `.codex/hooks.json` needs a new approval; an edit to `tools/agent-hooks.mts` does not.
- Untrusted hooks do not run; `pnpm verify` and CI still do.

## Changing the hooks

- `.claude/settings.json` and `.codex/hooks.json` hold the same hook body; change both in one PR.
- Call binaries from `node_modules/.bin` under the repository root, which follows a worktree. Use neither `pnpm exec` nor `CLAUDE_PROJECT_DIR`, which stays on the main checkout.
- Keep knip, Storybook, Vitest, Playwright, jscpd and `pnpm install` out of hooks: they are slow, and knip and Storybook rewrite the generated Storybook requires file.

### Validate the Storybook shadow plan

For each PR run, download `story-job-plan-<attempt>` and `story-results-<attempt>` from the same workflow attempt. Match their `revision` values. The plan lists every proposed file by shard. The results link to the live full shards and record runner admissions and queue seconds. Use `changedFiles` to compare PRs of similar size. For a partial rerun, use an earlier attempt only if it has the same tested revision and contains the missing shard.

For each failed interaction test or render problem, find the story path in the linked job log and check whether its suite's proposed shards contain it. Record each missed file. A setup failure, missing artifact, skipped suite or unattributed failure leaves that comparison inconclusive. Validate direct story changes, shared fixtures, deletions and failed dependency listings before switching the merge gate to the proposed matrix. Each selected file must occur once, and every missed failure needs an explanation and a regression test. The initial shard weights use story counts until per-file execution timings are available.
