import type { ReactElement } from 'react';
import { type PageOpening, usePluginPageRoot } from '#features/plugins';
import { workbenchPreviewLimit } from '#features/sessions';
import { pluginSymbol } from '../../../lib/product/plugin-symbol';
import {
  pluginCardLines,
  type PluginCardLine,
} from './sections/plugin-card-rows';
import {
  pluginCardKey,
  type SessionPluginCard,
} from './sections/plugin-card-section';
import {
  moreRow,
  type WorkbenchGroup,
  type WorkbenchRow,
} from './session-workbench-sheet-rows';

const lineRow =
  (card: WorkbenchRow) =>
  ({ title, value }: PluginCardLine, at: number): WorkbenchRow => ({
    key: `${card.key}:line:${at}`,
    label: title,
    value,
    visits: card,
  });

/*
 * A Plugin's card: its page's lines as rows, each opening the card's full view, or the card itself when it has
 * none, as a press on the card in the column does. A page with no lines to read keeps one row that opens it.
 */
export function pluginGroup({
  pluginId,
  card,
  page,
  tab,
  opening,
  lines,
}: SessionPluginCard): WorkbenchGroup {
  const key = pluginCardKey(pluginId, card.id);

  const open: WorkbenchRow = {
    key,
    label: `Open ${card.title}`,
    leading: pluginSymbol(card.icon),
    page: { title: card.title, children: tab ?? page },
  };

  return {
    key,
    title: card.title,
    rows: rowsForCard(open, lines ?? []),
    renderRows:
      opening && ((draw) => <PluginCardRows {...{ opening, open, draw }} />),
  };
}

function rowsForCard(
  open: WorkbenchRow,
  lines: readonly PluginCardLine[],
): WorkbenchRow[] {
  const more = lines.length - workbenchPreviewLimit;

  return [
    { ...open, hidden: lines.length > 0 },
    ...lines.slice(0, workbenchPreviewLimit).map(lineRow(open)),
    ...(more > 0 ? [moreRow(open.key, more, open)] : []),
  ];
}

// The sheet's row group observes only its own Page's latest content.
function PluginCardRows({
  opening,
  open,
  draw,
}: {
  opening: PageOpening;
  open: WorkbenchRow;
  draw: (row: WorkbenchRow) => ReactElement;
}): ReactElement {
  const lines = pluginCardLines(usePluginPageRoot(opening));
  const rows = rowsForCard(open, lines);

  return <>{rows.filter((row) => !row.hidden).map(draw)}</>;
}
