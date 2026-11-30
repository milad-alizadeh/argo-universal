import { useContext, useEffect, type ReactElement, type Ref } from 'react';
import { View, type ViewInstance, type ViewStyle } from 'react-native';
import { SvgCell } from '#primitives/visual';
import { TileVisibility } from './tile-visibility';
import { useTileIntersection } from './use-tile-intersection';

type CellProps = {
  children: ReactElement;
  index: number;
  width: number;
  gap: number;
  horizontal: boolean;
  onHeight: (index: number, height: number) => void;
};

export function TileCell(props: CellProps): ReactElement {
  const visible = useContext(TileVisibility).has(props.index);
  const { visible: intersects = true, attach } = useTileIntersection();
  useReleasedHeight(props);

  return (
    <SvgCell value={{ index: props.index, visible, intersects }}>
      <CellFrame {...props} attach={attach} />
    </SvgCell>
  );
}

function CellFrame(
  props: CellProps & { attach?: Ref<ViewInstance> },
): ReactElement {
  return (
    <View
      ref={props.attach}
      onLayout={(event) => {
        if (props.horizontal)
          props.onHeight(props.index, event.nativeEvent.layout.height);
      }}
      style={cellStyle(props)}
    >
      {props.children}
    </View>
  );
}

function cellStyle({ width, gap, horizontal }: CellProps): ViewStyle {
  return horizontal
    ? { width, marginRight: gap }
    : { width: '100%', marginBottom: gap };
}

function useReleasedHeight({ index, onHeight }: CellProps): void {
  useEffect(() => (): void => onHeight(index, 0), [index, onHeight]);
}
