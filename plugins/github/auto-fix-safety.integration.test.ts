import { expect, it } from 'vitest';
import {
  failChecks,
  failedItem,
  fixCommentPrompt,
  reviewComments,
  texts,
  watch,
} from './auto-fix-fixture';
import {
  attached,
  automationOf,
  pullOf12,
  refresh,
  tap as tapAutomation,
} from './auto-merge-fixture';
import { sha } from './github-fixture';
import { archivedSessions } from './journey-archive-fixture';
import { sessionId, type Journey } from './journey-fixture';
import { changePull } from './journey-watch-fixture';

const slow = 120_000;

const tap = (run: Journey, on: boolean): ReturnType<typeof tapAutomation> =>
  tapAutomation(run, { kind: 'fix', on });

const remark = { path: 'src/app.ts', line: 14, body: 'Rename this.' };

it(
  "quotes a review comment as the reviewer's words, and says when to ask rather than push",
  async () => {
    const run = await attached();

    await tap(run, true);
    reviewComments(run, { id: 1, ...remark });
    await watch(run);

    expect(texts(run)).toEqual([
      fixCommentPrompt(sha, [
        'Review comment on `src/app.ts` line 14:\n\n  > Rename this.',
      ]),
    ]);
  },
  slow,
);

it(
  'prompts only comments from the repository owner, members, collaborators and GitHub Apps',
  async () => {
    const run = await attached();

    await tap(run, true);
    reviewComments(
      run,
      {
        id: 1,
        ...remark,
        body: 'Mine.',
        user: { login: 'octocat', type: 'User' },
        author_association: 'OWNER',
      },
      {
        id: 2,
        ...remark,
        body: 'Outsider.',
        author_association: 'CONTRIBUTOR',
      },
      { id: 3, ...remark, body: 'Stranger.', author_association: 'NONE' },
      {
        id: 4,
        ...remark,
        body: 'Collaborator.',
        author_association: 'COLLABORATOR',
      },
      {
        id: 5,
        ...remark,
        body: 'App.',
        user: { login: 'linter[bot]', type: 'Bot' },
        author_association: 'NONE',
      },
    );
    await watch(run);

    expect(
      [
        ...texts(run)
          .join('\n')
          .matchAll(/> (.*)/g),
      ].map(([, quote]) => quote),
    ).toEqual(['Mine.', 'Collaborator.', 'App.']);
  },
  slow,
);

it(
  'auto-fixes, auto-merges, and auto-archives a pull request opened by someone else',
  async () => {
    const run = await attached();

    changePull(run, 12, { user: { login: 'someone-else' } });
    await refresh(run);

    expect(await automationOf(run)).toEqual({
      fix: { on: false, available: true },
      merge: { on: false, available: true },
      archive: { on: true, available: true },
    });

    await tap(run, true);
    expect((await automationOf(run)).fix).toEqual({
      on: true,
      available: true,
    });

    failChecks(run, sha, 'lint');
    reviewComments(run, { id: 1, ...remark });
    await watch(run);

    expect(texts(run)).toEqual([
      fixCommentPrompt(sha, [
        failedItem('lint'),
        'Review comment on `src/app.ts` line 14:\n\n  > Rename this.',
      ]),
    ]);

    pullOf12(run).mergeable_state = 'clean';
    await tapAutomation(run, { kind: 'merge', on: true });

    expect(pullOf12(run).merged).toBe(true);

    await watch(run);
    expect(archivedSessions(run)).toEqual([sessionId]);
  },
  slow,
);
