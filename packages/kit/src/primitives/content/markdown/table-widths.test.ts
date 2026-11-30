import { expect, it } from 'vitest';
import { columnWidths } from './table-widths';

const grows = (rows: string[][]): number[] =>
  columnWidths(rows).map((width) => width.grow);

it('fixes short columns at their content widths when there is prose', () => {
  const [number, workstream] = columnWidths([
    ['#', 'Workstream', 'Current state'],
    [
      '1396',
      'Sessions & Schedules',
      'A long sentence about what is left to do here.',
    ],
  ]);

  expect(number).toEqual({ grow: 0, minWidth: 51 });
  expect(workstream).toEqual({ grow: 0, minWidth: 170 });
});

it('gives a column just past the short-column cutoff room to grow', () => {
  const [prose] = columnWidths([['A short sentence here', 'Value']]);

  expect(prose?.grow).toBeGreaterThan(0);
});

it('keeps equal columns equal', () => {
  const [left, right] = grows([
    ['Column one', 'Column two'],
    [
      'A matching sentence in both columns.',
      'A matching sentence in both columns.',
    ],
  ]);

  expect(left).toBe(right);
});

it('lets the last column fill the remaining width when every column is short', () => {
  const [first, last] = columnWidths([
    ['Name', 'Value'],
    ['Size', 'Small'],
  ]);

  expect(first?.grow).toBe(0);
  expect(last?.grow).toBeGreaterThan(0);
});

it('counts a heading when it is longer than every cell', () => {
  const [heading = 0, cell = 0] = grows([
    ['Current state / next action', 'x'],
    ['ok', 'y'],
  ]);

  expect(heading).toBeGreaterThan(cell);
});

it('stops a column of prose from widening without end', () => {
  const short = 'word '.repeat(20);
  const long = 'word '.repeat(200);

  expect(grows([[short, long]])).toEqual(grows([[long, long]]));
});

it('keeps a minimum width for a column with nothing in it', () => {
  const [empty] = columnWidths([['', 'Value']]);

  expect(empty?.minWidth).toBeGreaterThan(0);
});

it('reads a row with missing cells as empty there', () => {
  expect(grows([['One', 'Two'], ['Three']])).toHaveLength(2);
});

it('has no columns when the table has no rows', () => {
  expect(columnWidths([])).toEqual([]);
});
