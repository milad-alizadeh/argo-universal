import type { SessionChangesOutput } from '@repo/contracts';
import { describe, expect, it } from 'vitest';
import type { ChangesComparison } from '../view/changes-comparison';
import {
  branchesOf,
  changesQuery,
  comparisonInput,
  filesFromPages,
} from './files-pages';

const file = (
  path: string,
  additions: number | null,
): SessionChangesOutput['files'][number] => ({
  operation: 'modify',
  path,
  additions,
  deletions: 0,
});

const page = (
  files: SessionChangesOutput['files'],
  nextCursor: number | null,
): SessionChangesOutput => ({
  mainBranch: 'trunk',
  summary: { files: 3, additions: 4, deletions: 0 },
  files,
  nextCursor,
});

describe('file pages', () => {
  it('has no files until the first page arrives', () => {
    expect(filesFromPages()).toEqual({});
  });

  it('lists each path once across pages, with the first page’s totals', () => {
    const changes = filesFromPages([
      page([file('/a', 1), file('/b', null)], 2),
      page([file('/b', 3), file('/c', 0)], null),
    ]);

    expect(changes.files?.map(({ path, added }) => [path, added])).toEqual([
      ['/a', 1],
      ['/b', 3],
      ['/c', 0],
    ]);
    expect(changes.summary?.files).toBe(3);
    expect(changes.mainBranch).toBe('trunk');
  });
});

describe('comparisons and branches', () => {
  const fixRef = 'refs/heads/fix';
  const branches = { branches: [{ name: 'fix', ref: fixRef }] };

  it('compares against a branch by its ref once the branches name it', () => {
    expect(
      comparisonInput({ kind: 'branch', branch: 'fix' }, branches),
    ).toEqual({ branch: fixRef });
    expect(comparisonInput({ kind: 'branch', branch: 'fix' })).toEqual({
      branch: 'fix',
    });
    expect(comparisonInput({ kind: 'uncommitted' }, branches)).toBe(
      'uncommitted',
    );
  });

  it('reads a picked branch only once its ref is known, so the same pages are not read twice', () => {
    const scope = { sessionId: 's', open: true, revision: {} };
    const picked: ChangesComparison = { kind: 'branch', branch: 'fix' };

    expect(changesQuery(scope, picked).open).toBe(false);
    expect(changesQuery(scope, picked, branches)).toEqual({
      sessionId: 's',
      open: true,
      comparison: { branch: fixRef },
    });
    expect(changesQuery(scope, { kind: 'main' }).open).toBe(true);
    expect(changesQuery({ ...scope, open: false }, picked, branches).open).toBe(
      false,
    );
  });

  it('offers the branch names, and says while they load or why they failed', () => {
    expect(branchesOf({ data: branches, pending: false })).toEqual({
      names: ['fix'],
      loading: false,
      loadError: undefined,
    });
    expect(branchesOf({ pending: true, error: 'offline' })).toEqual({
      names: [],
      loading: true,
      loadError: 'offline',
    });
  });
});
