import { type ReactNode, useState } from 'react';
import { type LayoutChangeEvent, View } from 'react-native';

// --breakpoint-medium, read against the row's own width: a Feed beside a sidebar is narrower than its window.
const pairWidth = 600;

// gap-x-6: the space between a pair.
const columnGap = 24;

const cellWidth = (width: number): number =>
  width >= pairWidth ? (width - columnGap) / 2 : width;

// Until measured, the fences stack: a fence sizes from the row, so the row must hold its own width first.
export function FenceRow({
  cells,
}: {
  cells: { key: string; node: ReactNode }[];
}): React.JSX.Element {
  const [width, setWidth] = useState<number>();

  const onLayout = (event: LayoutChangeEvent): void =>
    setWidth(event.nativeEvent.layout.width);

  return (
    <View onLayout={onLayout} className="flex-row flex-wrap gap-x-6 gap-y-4">
      {cells.map(({ key, node }) => (
        <View
          key={key}
          style={{ width: width === undefined ? '100%' : cellWidth(width) }}
        >
          {node}
        </View>
      ))}
    </View>
  );
}
