import { describe, expect, it } from 'vitest';
import type { ChangedFile } from '../view/changes-view-props';
import {
  compared,
  initialChangesState,
  markedViewed,
  refreshed,
  restored,
  setOpen,
} from './changes-state';

const pathA = '/repo/a.ts';

const fileA: ChangedFile = {
  path: pathA,
  operation: 'modify',
  added: 2,
  removed: 1,
};

const marked = refreshed(markedViewed(initialChangesState, pathA, true), [
  fileA,
]);

describe('picking a comparison', () => {
  it('starts the Viewed marks and folds over for a different one', () => {
    const folded = setOpen(marked, pathA, false);

    expect(compared(folded, { kind: 'uncommitted' })).toEqual({
      comparison: { kind: 'uncommitted' },
      viewed: {},
      folded: [],
    });
  });

  it('keeps everything for the comparison already in force', () => {
    expect(compared(marked, { kind: 'main' })).toBe(marked);
  });

  it('tells branches apart by name', () => {
    const release = compared(marked, { kind: 'branch', branch: 'release' });
    const viewed = markedViewed(release, '/repo/b.ts', true);

    expect(compared(viewed, { kind: 'branch', branch: 'release' })).toBe(
      viewed,
    );
    expect(compared(viewed, { kind: 'branch', branch: 'main' }).viewed).toEqual(
      {},
    );
  });
});

describe('marking a file Viewed', () => {
  it('lists each path once and clears it again', () => {
    const twice = markedViewed(marked, pathA, true);

    expect(Object.keys(twice.viewed)).toEqual([pathA]);
    expect(markedViewed(twice, pathA, false).viewed).toEqual({});
  });
});

describe('a Viewed file that changes', () => {
  it('is no longer Viewed and opens again', () => {
    const folded = setOpen(marked, pathA, false);
    const changed = refreshed(folded, [{ ...fileA, added: 3 }]);

    expect(folded.folded).toEqual([pathA]);
    expect(changed.viewed).toEqual({});
    expect(changed.folded).toEqual([]);
  });

  it('keeps the state while the file is as it was', () => {
    expect(refreshed(marked, [fileA])).toBe(marked);
  });
});

describe('Viewed marks kept from an earlier run', () => {
  const fingerprint = [
    fileA.operation,
    fileA.oldPath,
    fileA.added,
    fileA.removed,
  ].join(':');

  const kept = { [pathA]: fingerprint };

  it('are Viewed and folded as marking them is', () => {
    const shown = restored(
      initialChangesState,
      initialChangesState.comparison,
      kept,
    );

    expect(shown.viewed).toEqual(kept);
    expect(shown.folded).toEqual([pathA]);
  });

  it('give way to a mark made in this run', () => {
    const made = refreshed(markedViewed(initialChangesState, pathA, true), [
      fileA,
    ]);

    expect(
      restored(made, made.comparison, { [pathA]: 'an older fingerprint' })
        .viewed,
    ).toEqual(made.viewed);
  });

  it('are not applied to another comparison', () => {
    const release = compared(initialChangesState, {
      kind: 'branch',
      branch: 'release',
    });

    expect(restored(release, initialChangesState.comparison, kept)).toBe(
      release,
    );
  });

  it('that the file no longer matches open again when the files load', () => {
    const shown = refreshed(
      restored(initialChangesState, initialChangesState.comparison, kept),
      [{ ...fileA, added: 9 }],
    );

    expect(shown.viewed).toEqual({});
    expect(shown.folded).toEqual([]);
  });

  it('change nothing when there is nothing new to restore', () => {
    expect(restored(marked, marked.comparison, {})).toBe(marked);
    expect(restored(marked, marked.comparison, { [pathA]: 'x' })).toBe(marked);
  });
});
