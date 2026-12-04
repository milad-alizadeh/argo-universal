import type { ChangesSummary } from '@repo/contracts';
import { type JSX, useSyncExternalStore } from 'react';
import type { FileDiff } from '#features/feed';
import {
  changesProps,
  useChangesStory,
} from '../../../features/changes/view/changes-story.mocks';
import { FramedSessionPreview } from './session-detail-view-framed.mocks';
import { idleSession } from './session-detail-view.mocks';

// A file the Turn has edited, with the line counts every Changes surface must report for it.
const edited = (path: string, added: number, removed: number): FileDiff => ({
  path,
  operation: 'modify',
  hunks: [],
  added,
  removed,
});

/*
 * What the Checkout holds as the Turn opens, and what it holds once the Agent has edited more. The second reading
 * is the one the Inspector refetches and the snapshot the Feed carries does not (#1480).
 */
const firstFiles = [edited('/repo/src/feed.ts', 3, 1)];

const laterFiles = [
  ...firstFiles,
  edited('/repo/src/changes.ts', 10, 2),
  edited('/repo/src/workbench.ts', 4, 0),
];

// The counts the assertions name, checked here against the catalog rather than recomputed beside them.
export const firstTotals: ChangesSummary = {
  files: 1,
  additions: 3,
  deletions: 1,
};

export const laterTotals: ChangesSummary = {
  files: 3,
  additions: 17,
  deletions: 3,
};

const totalsOf = (files: readonly FileDiff[]): ChangesSummary => ({
  files: files.length,
  additions: files.reduce((sum, file) => sum + file.added, 0),
  deletions: files.reduce((sum, file) => sum + file.removed, 0),
});

const holds = (files: readonly FileDiff[], totals: ChangesSummary): boolean => {
  const read = totalsOf(files);

  return (
    read.files === totals.files &&
    read.additions === totals.additions &&
    read.deletions === totals.deletions
  );
};

if (!holds(firstFiles, firstTotals) || !holds(laterFiles, laterTotals))
  throw new Error('Recorded catalog needs the totals the assertions name');

const firstReading = changesProps(firstFiles);

const laterReading = changesProps(laterFiles);

let reading = firstReading;

const readers = new Set<() => void>();

const recordReading = (changes: typeof firstReading): void => {
  reading = changes;

  for (const redraw of readers) redraw();
};

export const turnStarted = (): void => recordReading(firstReading);

export const moreFilesEdited = (): void => recordReading(laterReading);

const watchReading = (redraw: () => void): (() => void) => {
  readers.add(redraw);

  return (): void => void readers.delete(redraw);
};

// The header retains the snapshot totals while the visible Checkout reading changes.
export function LiveChangedSession(): JSX.Element {
  const current = useSyncExternalStore(watchReading, () => reading);
  const changes = useChangesStory(current);

  return (
    <FramedSessionPreview
      {...idleSession}
      state="open"
      changes={changes}
      header={{
        ...idleSession.header,
        changes: { open: false, onOpenChange: () => {}, summary: firstTotals },
      }}
    />
  );
}
