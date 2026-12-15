import type { ReactElement } from 'react';
import { View } from 'react-native';
import { ScrollFadeView } from '../../../scroll-fade/scroll-fade';
import { trayClassName } from '../../../tray-surface';
import { wrapKitDrawing } from '../../../wrapped-component';
import { CellContent, columnClass } from './table-cell';
import { HeaderCell } from './table-header';
import type { TableColumn, TableProps } from './table-props';
import { cellOf, type TableRow } from './table-rows';
import { Separators } from './table-scroll-separators';
import { MeasuredScrollCell, ScrollRowSizes } from './table-scroll-sizes';
import { useScrollWidths, type ScrollWidths } from './table-scroll-widths';

type ScrollProps = TableProps & {
  rows: readonly TableRow[];
};

const trayClass = `relative overflow-hidden ${trayClassName}`;

/*
 * A Markdown pipe table at every width, and compactLayout "scroll" at compact widths: the whole grid, first column
 * included, scrolls sideways as one in the tray. The columns sit side by side, each as wide as its widest cell, and
 * each row is as tall as its tallest cell. Separators run unbroken across the row. Every cell stays in the
 * accessibility tree, so links remain reachable.
 */
export function TableScroll(props: ScrollProps): ReactElement {
  const widths = useScrollWidths(props.columns);

  return (
    <View
      role="table"
      accessibilityLabel={props.accessibilityLabel}
      className={trayClass}
    >
      <ScrollRowSizes>
        <CardBackground />
        <View onLayout={widths.onViewport}>
          <ScrollFadeView
            horizontal
            contentContainerClassName="items-start"
            contentContainerStyle={widths.contentStyle}
          >
            {props.columns.map((column, index) => (
              <Column
                key={column.id}
                {...props}
                column={column}
                first={index === 0}
                widths={widths}
              />
            ))}
          </ScrollFadeView>
        </View>
        <Separators rows={props.rows} />
      </ScrollRowSizes>
    </View>
  );
}

// The card under the rows; the header row sits on the tray above it.
function CardBackground(): ReactElement {
  return (
    <View
      aria-hidden
      className="absolute inset-x-1 bottom-1 top-8 rounded-xl bg-card"
    />
  );
}

type ColumnProps = ScrollProps & {
  column: TableColumn;
  first: boolean;
  widths: ScrollWidths;
};

// A column sized by its content takes no width class: the widest of its heading and cells decides it.
const scrollColumnClass = (column: TableColumn): string =>
  column.grow === undefined ? columnClass(column, false) : 'shrink-0';

function Column(props: ColumnProps): ReactElement {
  const { column, widths } = props;

  return (
    <View
      onLayout={widths.onColumn(column.id)}
      className={scrollColumnClass(column)}
      style={widths.proseStyle(column)}
    >
      <HeaderCell {...props} className="h-8 justify-center" />
      {props.rows.map((row) => (
        <Cell key={row.key} column={column} row={row} first={props.first} />
      ))}
    </View>
  );
}

interface CellProps {
  column: TableColumn;
  row: TableRow;
  first: boolean;
}

// The first column's cell names its row for assistive technology, as a row of the grid does.
function Cell({ column, row, first }: CellProps): ReactElement {
  const cell = cellOf(row, column);

  return (
    <MeasuredScrollCell
      row={row.key}
      column={column.id}
      role="cell"
      accessibilityLabel={first ? row.accessibilityLabel : undefined}
      contentClassName="min-h-12 py-3"
    >
      {wrapKitDrawing(
        cell.wrap,
        <CellContent cell={cell} column={column} first={first} />,
      )}
    </MeasuredScrollCell>
  );
}
