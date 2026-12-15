/*
 * Which columns of a Markdown pipe table hold prose. A pipe table names no widths, and the Table measures each short
 * column at its widest cell, so the text only decides which columns wrap: prose wraps rather than widens, and shares
 * the room the short columns leave in proportion to how much of it each holds.
 */

// A column's share of that room, zero for a short column, and the width a prose column never goes under.
export interface ColumnWidth {
  grow: number;
  minWidth?: number;
}

/*
 * The text is measured in characters, which is all a table token gives. A column whose longest text runs past
 * `keptChars` is prose; one longer than `mostChars` takes no larger a share for it.
 */
const keptChars = 20;

const mostChars = 44;

// The average width of one character at body size, for the room a prose column keeps before it wraps.
const charWidth = 8.5;

const longest = (texts: readonly string[]): number =>
  texts.reduce((most, text) => Math.max(most, text.trim().length), 0);

// One column's width from every line of text in it, its heading included.
export function columnWidth(texts: readonly string[]): ColumnWidth {
  const chars = Math.min(longest(texts), mostChars);

  if (chars <= keptChars) return { grow: 0 };

  return { grow: chars, minWidth: Math.round(keptChars * charWidth) };
}

// Each column's width, from the table's cells read column by column. A row with missing cells counts as empty there.
export function columnWidths(
  rows: readonly (readonly string[])[],
): ColumnWidth[] {
  const columns = rows.reduce((most, row) => Math.max(most, row.length), 0);

  return Array.from({ length: columns }, (_, column) =>
    columnWidth(rows.map((row) => row[column] ?? '')),
  );
}
