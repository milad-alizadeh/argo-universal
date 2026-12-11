import { describe, expect, it } from 'vitest';
import { ArchiveBudget } from './limits';

const budgetMessage = 'Agent archive exceeds the extracted file budget';

const mebibyte = 1_048_576;

const fill = (budget: ArchiveBudget, entries: number, bytes: number): void => {
  const size = Math.ceil(bytes / entries);

  for (let index = 0; index < entries; index += 1)
    budget.accept(`dist-package/file-${index}`, size);
};

describe('ArchiveBudget', () => {
  /*
   * Cursor 2026.12.04 for darwin-x64, the largest of its Registry archives:
   * 439 entries that extract to 634,034,217 bytes.
   */
  it("accepts an archive the size of Cursor's Agent", () => {
    expect(() =>
      fill(new ArchiveBudget('/agents/cursor'), 439, 634_034_217),
    ).not.toThrow();
  });

  it('refuses an archive that extracts to more than 1 GiB', () => {
    const budget = new ArchiveBudget('/agents/bomb');
    budget.accept('agent', 1024 * mebibyte);

    expect(() => budget.accept('padding', 1)).toThrow(budgetMessage);
  });

  it('refuses an archive with more than 10,000 entries', () => {
    const budget = new ArchiveBudget('/agents/many');
    fill(budget, 10_000, 10_000);

    expect(() => budget.accept('one-more', 1)).toThrow(budgetMessage);
  });

  it('refuses an entry that escapes the installation folder', () => {
    expect(() =>
      new ArchiveBudget('/agents/escape').accept('../outside', 1),
    ).toThrow('Launch file escapes the managed installation');
  });
});
