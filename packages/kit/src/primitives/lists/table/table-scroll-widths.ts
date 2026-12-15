import { useState } from 'react';
import type { LayoutChangeEvent, ViewStyle } from 'react-native';
import { useSpacing } from '../../../use-spacing';
import type { TableColumn } from './table-props';

/*
 * A column with a share (`grow` above zero) holds prose: it wraps rather than widens past its share of the room the
 * other columns leave. Every other column is as wide as its widest cell, which the layout measures rather than guesses.
 */
export interface ScrollWidths {
  // The scrolled row's inset and the gap between its columns, which the room for prose is reckoned from.
  contentStyle: ViewStyle;
  onViewport: (event: LayoutChangeEvent) => void;
  onColumn: (column: string) => (event: LayoutChangeEvent) => void;
  proseStyle: (column: TableColumn) => ViewStyle | undefined;
}

const isProse = (column: TableColumn): boolean => (column.grow ?? 0) > 0;

type Widths = ReadonlyMap<string, number>;

function measured(current: Widths, column: string, width: number): Widths {
  return current.get(column) === width
    ? current
    : new Map(current).set(column, width);
}

interface Room {
  viewport: number;
  widths: Widths;
  inset: number;
  gap: number;
}

// The room the fixed columns leave, divided among the prose columns by their shares.
function proseRoom(columns: readonly TableColumn[], room: Room): number {
  const fixed = columns
    .filter((column) => !isProse(column))
    .reduce((sum, column) => sum + (room.widths.get(column.id) ?? 0), 0);

  const gaps = room.gap * Math.max(0, columns.length - 1);

  return room.viewport - room.inset * 2 - gaps - fixed;
}

const totalShare = (columns: readonly TableColumn[]): number =>
  columns.reduce((sum, column) => sum + (column.grow ?? 0), 0);

function proseWidth(
  column: TableColumn,
  room: number,
  shares: number,
): ViewStyle | undefined {
  if (!isProse(column)) return undefined;

  const least = column.minWidth ?? 0;
  const share = shares > 0 ? (room * (column.grow ?? 0)) / shares : 0;

  return { minWidth: least, maxWidth: Math.max(least, share) };
}

export function useScrollWidths(columns: readonly TableColumn[]): ScrollWidths {
  const [viewport, setViewport] = useState(0);
  const [widths, setWidths] = useState<Widths>(new Map());
  const inset = useSpacing('--spacing-3');
  const gap = useSpacing('--spacing-4');
  const room = proseRoom(columns, { viewport, widths, inset, gap });
  const shares = totalShare(columns);

  return {
    contentStyle: { paddingHorizontal: inset, columnGap: gap },
    onViewport: (event) => setViewport(event.nativeEvent.layout.width),
    onColumn: (column) => (event) => {
      const width = event.nativeEvent.layout.width;
      setWidths((current) => measured(current, column, width));
    },
    proseStyle: (column) => proseWidth(column, room, shares),
  };
}
