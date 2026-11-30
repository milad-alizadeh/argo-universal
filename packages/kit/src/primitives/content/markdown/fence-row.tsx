import { type ReactNode, useState } from 'react';
import { type LayoutChangeEvent, View } from 'react-native';

// --breakpoint-medium: below it a row of fences stacks, as the phone's Feed does.
const pairWidth = 600;

const columnGap = 24;

const rowGap = 16;

const columns = (width: number): number => (width >= pairWidth ? 2 : 1);

const cellWidth = (width: number): number =>
  columns(width) === 2 ? (width - columnGap) / 2 : width;

// Two to a row from the medium width, one below it; until measured, the fences stack.
export function FenceRow({
  cells,
}: {
  cells: { key: string; node: ReactNode }[];
}): React.JSX.Element {
  const [width, setWidth] = useState(0);

  const onLayout = (event: LayoutChangeEvent): void =>
    setWidth(event.nativeEvent.layout.width);

  return (
    <View
      onLayout={onLayout}
      style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap, rowGap }}
    >
      {cells.map(({ key, node }) => (
        <View
          key={key}
          style={{ width: width > 0 ? cellWidth(width) : '100%' }}
        >
          {node}
        </View>
      ))}
    </View>
  );
}
