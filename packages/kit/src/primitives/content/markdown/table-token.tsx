import type { Token, Tokens } from 'marked';
import { useContext, type ReactElement } from 'react';
import { withOccurrenceKeys } from '#kit/occurrence-keys';
import { Text } from '#primitives/content/text';
import { Table, type TableProps } from '#primitives/lists/table';
import { useSpacing } from '../../../use-spacing';
import { ClampedBlock } from './clamped-block';
import { InlineTokens } from './inline-tokens';
import type { BlockTokenProps } from './markdown-tokens';
import { MarkdownSelectable } from './markdown-tone';
import { columnWidths } from './table-widths';

// A cell's text breaks inside its column rather than over the next one, and selects like the rest of the Feed.
function CellText({ tokens }: { tokens: Token[] }): ReactElement {
  const selectable = useContext(MarkdownSelectable);

  return (
    <Text selectable={selectable} className="min-w-0 shrink wrap-anywhere">
      <InlineTokens tokens={tokens} />
    </Text>
  );
}

function Cells({ cells }: { cells: Tokens.TableCell[] }): ReactElement[] {
  return withOccurrenceKeys(cells, (cell) => cell.text).map(
    ({ item: cell, key }, column) => (
      <Table.Cell key={key} column={String(column)} text={cell.text}>
        <CellText tokens={cell.tokens} />
      </Table.Cell>
    ),
  );
}

// A pipe table names no widths, so its own text decides each column's share.
const tableTexts = (token: Tokens.Table): string[][] => [
  token.header.map((cell) => cell.text),
  ...token.rows.map((row) => row.map((cell) => cell.text)),
];

function tableColumns(token: Tokens.Table, gap: number): TableProps['columns'] {
  const widths = columnWidths(tableTexts(token));

  return token.header.map((cell, index) => {
    const width = widths[index];
    const end = token.align[index] === 'right';
    const paddingEnd =
      end &&
      index + 1 < token.header.length &&
      token.align[index + 1] !== 'right'
        ? gap
        : undefined;

    return {
      id: String(index),
      title: inlineText(cell.tokens),
      header: <InlineTokens tokens={cell.tokens} />,
      grow: width?.grow,
      minWidth: width && width.minWidth + (paddingEnd ?? 0),
      align: end ? 'end' : 'start',
      paddingEnd,
    };
  });
}

// A Markdown table grows in source order. Each successive row keeps its key as any cell changes.
function tableRows(token: Tokens.Table): ReactElement[] {
  return withOccurrenceKeys(token.rows, () => 'row').map(
    ({ item: cells, key }) => (
      <Table.Row key={key} id={key}>
        {Cells({ cells })}
      </Table.Row>
    ),
  );
}

// Pipe tables use the same scrolling Table as Plugin content.
export function TableToken({
  token,
}: BlockTokenProps<Tokens.Table>): ReactElement {
  const gap = useSpacing('--spacing-4');

  return (
    <ClampedBlock>
      <Table columns={tableColumns(token, gap)} overflow="scroll">
        {tableRows(token)}
      </Table>
    </ClampedBlock>
  );
}

function inlineText(tokens: Token[]): string {
  return tokens.map(tokenText).join('');
}

function tokenText(token: Token): string {
  if (!('tokens' in token)) return tokenPlainText(token);

  return token.tokens ? inlineText(token.tokens) : tokenPlainText(token);
}

function tokenPlainText(token: Token): string {
  return 'text' in token ? token.text : '';
}
