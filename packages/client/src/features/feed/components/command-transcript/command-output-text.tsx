import { withOccurrenceKeys } from '@repo/kit/occurrence-keys';
import { syntaxRuns, syntaxRunsText } from '@repo/kit/primitives/content/code';
import { Text } from '@repo/kit/primitives/content/text';
import { type ReactNode, Fragment } from 'react';
import {
  readLines,
  penAfter,
  type ShellLine,
} from '../../../../lib/product/shell-output-lines';

// Only parse complete structured values. Ordinary terminal prose keeps its terminal marks.
function structured(text: string): boolean {
  if (!/^\s*[[{]/.test(text)) return false;

  try {
    JSON.parse(text);

    return true;
  } catch {
    return false;
  }
}

export function terminalLine(line: ShellLine): ReactNode {
  const text = line.map((span) => span.text).join('');

  if (!line.some((span) => span.tone) && structured(text)) {
    const runs = syntaxRuns(text, 'json');

    if (runs) return syntaxRunsText(runs);
  }

  if (line.length === 1 && !line[0]?.tone) return tableRow(text);

  return withOccurrenceKeys(line, (span) => span.text).map(({ key, item }) => (
    <Text role="code" key={key} tone={item.tone}>
      {item.text}
    </Text>
  ));
}

export function previewText(text: string, output: string): ReactNode {
  const normalized = output.replaceAll('\r\n', '\n').replace(/\n$/, '');
  const start = normalized.length - text.length;
  const pen = start > 0 ? penAfter(normalized.slice(0, start)) : undefined;
  const { lines } = readLines(text, pen);

  return withOccurrenceKeys(lines, (line) =>
    line.map((span) => span.text).join(''),
  ).map(({ item, key }, index) => (
    <Fragment key={key}>
      {index > 0 ? '\n' : null}
      {terminalLine(item)}
    </Fragment>
  ));
}

// Highlight numeric cells in pipe tables without classifying surrounding prose as code.
function tableRow(text: string): ReactNode {
  if (!/^\s*\|[^|]*\|.*\|\s*$/.test(text)) return text;
  const cells = text.split(/(\|)/);

  return syntaxRunsText(
    cells.map((cell) => ({
      text: cell,
      type: /^\s*-?\d+(?:\.\d+)?\s*$/.test(cell) ? 'constant' : undefined,
    })),
  );
}
