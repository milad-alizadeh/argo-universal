import { Platform, useWindowDimensions } from 'react-native';
import type { ListLook } from '../../../list-look';
import { useListLook } from '../../../list-look-context';
import type { ListProps } from './list-props';

// The smallest a row draws: a one-line compact or menu row, and a regular row. Under, never over, so Legend List mounts enough rows and not too few.
const nativeRowEstimates = { oneLine: 36, regular: 56 } as const;

// Web rows measure shorter: Sessions 40–44px, Feed history 20–56px (median 32).
const webRowEstimates = { oneLine: 32, regular: 36 } as const;

const rowEstimates =
  Platform.OS === 'web' ? webRowEstimates : nativeRowEstimates;

// How far ahead of the window a List of more than a window of rows draws, as the Feed does, so a fling does not outrun its rows.
const longListDrawDistance = 800;

type Measures = Required<Pick<ListProps<never>, 'estimatedItemSize'>> &
  Pick<ListProps<never>, 'drawDistance'>;

type Asked = Pick<ListProps<never>, 'estimatedItemSize' | 'drawDistance'>;

const lookEstimate = ({ compact, menu }: ListLook): number =>
  compact || menu ? rowEstimates.oneLine : rowEstimates.regular;

const drawnAhead = (asked: Asked, outruns: boolean): number | undefined =>
  asked.drawDistance ?? (outruns ? longListDrawDistance : undefined);

type LegendStreamSizing = {
  asked: Asked;
  look: ListLook;
  rows: number;
  height: number;
};

export function legendStreamMeasures({
  asked,
  look,
  rows,
  height,
}: LegendStreamSizing): Measures {
  const estimate = asked.estimatedItemSize ?? lookEstimate(look);

  return {
    estimatedItemSize: estimate,
    drawDistance: drawnAhead(asked, rows * estimate > height),
  };
}

/*
 * What a List of children tells Legend List about its rows, which it cannot measure before it draws them: a row size
 * from the List look (Legend List swaps in the average of the rows it has measured, per item type, once it has some),
 * and a longer draw distance when the rows outrun the window. A caller's own always wins. Returns the window's height
 * it read, for the List's own cap.
 */
export function useChildSizing(
  asked: Asked,
  rows: number,
): Measures & { height: number } {
  const { height } = useWindowDimensions();
  const look = useListLook();

  return {
    height,
    ...legendStreamMeasures({ asked, look, rows, height }),
  };
}
