import type { ChangeRowProps } from './change-row';
import {
  closedChange,
  draftChange,
  mergedChange,
  openChange,
} from './change-stage/change-stage-fixtures';
import { pullRequestMocks } from './session-pull-request.mocks';

// A story supplies onOpen; a fixture is the Change the row draws, in the stage ChangeStage names.
type ChangeRowFixture = Omit<ChangeRowProps, 'onOpen'>;

// The whole meta line: the diff total, then the Change's checks still running.
export const checksRunningChangeRow = {
  change: { ...pullRequestMocks.checksRunning, ...openChange },
} satisfies ChangeRowFixture;

export const largeChangeRow = {
  change: {
    ...checksRunningChangeRow.change,
    number: 2888,
    summary: { files: 151, additions: 4518, deletions: 1731 },
    checks: {
      passed: 27,
      failing: 0,
      running: 2,
      total: 29,
      details: Array.from({ length: 29 }, (_, index) => ({
        name: `Check ${index + 1}`,
        state: index < 27 ? ('passed' as const) : ('running' as const),
      })),
    },
  },
} satisfies ChangeRowFixture;

export const checksFailingChangeRow = {
  change: { ...pullRequestMocks.checksFailing, ...openChange },
} satisfies ChangeRowFixture;

export const checksPassedChangeRow = {
  change: { ...pullRequestMocks.checksPassed, ...openChange },
} satisfies ChangeRowFixture;

// No diff total and no checks yet, so the meta line carries the modifier alone.
export const draftChangeRow = {
  change: { ...pullRequestMocks.followUp, ...draftChange },
} satisfies ChangeRowFixture;

export const mergedChangeRow = {
  change: { ...pullRequestMocks.merged, ...mergedChange },
} satisfies ChangeRowFixture;

export const closedChangeRow = {
  change: { ...pullRequestMocks.closed, ...closedChange },
} satisfies ChangeRowFixture;

// GitHub's rate limit refused the latest read: the row keeps what it last knew, with a dash where its checks go.
export const rateLimitedChangeRow = {
  change: { ...checksPassedChangeRow.change, stale: 'rateLimited' as const },
} satisfies ChangeRowFixture;

const overflowChecks = Array.from({ length: 24 }, (_, index) => ({
  name: `Workflow ${index + 1}`,
  state: 'passed' as const,
}));

export const checksOverflowChangeRow = {
  change: {
    ...checksPassedChangeRow.change,
    checks: {
      passed: 24,
      failing: 0,
      running: 0,
      total: 24,
      details: overflowChecks,
    },
  },
} satisfies ChangeRowFixture;

// GitHub can name two checks alike, as when one job runs for a push and for its pull request.
export const duplicateChecksChangeRow = {
  change: {
    ...checksPassedChangeRow.change,
    checks: {
      passed: 1,
      failing: 1,
      running: 0,
      total: 2,
      details: [
        { name: 'End-to-end tests (Electron)', state: 'passed' as const },
        { name: 'End-to-end tests (Electron)', state: 'failing' as const },
      ],
    },
  },
} satisfies ChangeRowFixture;

const hiddenText = (row: Element): string[] =>
  [...row.querySelectorAll('[aria-hidden="true"]')].map(
    (node) => node.textContent,
  );

// A menu row's words as a screen reader hears them: its icon is hidden from one.
export const spokenText = (row: Element): string =>
  hiddenText(row).reduce(
    (text, glyph) => text.replace(glyph, ''),
    row.textContent,
  );

export const disconnectedChangeRow = {
  change: { ...checksPassedChangeRow.change, stale: 'signIn' as const },
};
