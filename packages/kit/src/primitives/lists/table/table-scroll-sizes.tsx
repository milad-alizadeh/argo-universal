import {
  createContext,
  use,
  useCallback,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { View, type LayoutChangeEvent, type ViewProps } from 'react-native';

// Each row's height as each column measured it.
type RowSizes = ReadonlyMap<string, ReadonlyMap<string, number>>;

interface Measurement {
  row: string;
  column: string;
  height: number;
}

interface Sizes {
  rows: RowSizes;
  measure: (measurement: Measurement) => void;
}

const ScrollSizes = createContext<Sizes>({
  rows: new Map(),
  measure: () => {},
});

/*
 * The columns are laid out side by side, so a row is one cell in each. Each cell measures its natural content and the
 * row takes the tallest, including after text or width changes.
 */
export function ScrollRowSizes({
  children,
}: {
  children: ReactNode;
}): ReactElement {
  const [rows, setRows] = useState<RowSizes>(new Map());

  const measure = useCallback<Sizes['measure']>((measurement) => {
    setRows((current) => measuredRows(current, measurement));
  }, []);

  return <ScrollSizes value={{ rows, measure }}>{children}</ScrollSizes>;
}

export function useScrollRowHeight(row: string): number | undefined {
  const sizes = use(ScrollSizes).rows.get(row);

  return sizes && Math.max(...sizes.values());
}

interface RowProps extends ViewProps {
  row: string;
  column: string;
  contentClassName: string;
}

// One cell, as tall as its row; its content starts at the top, so a wrapping cell grows down beside one-line cells.
export function MeasuredScrollCell(props: RowProps): ReactElement {
  const { row, column, children, contentClassName, ...view } = props;
  const { measure } = use(ScrollSizes);
  const height = useScrollRowHeight(row);

  const onLayout = (event: LayoutChangeEvent): void =>
    measure({ row, column, height: event.nativeEvent.layout.height });

  return (
    <View {...view} style={{ height }}>
      <View onLayout={onLayout} className={contentClassName}>
        {children}
      </View>
    </View>
  );
}

function measuredRows(
  current: RowSizes,
  { row, column, height }: Measurement,
): RowSizes {
  const columns = current.get(row);

  if (columns?.get(column) === height) return current;

  return new Map(current).set(row, new Map(columns).set(column, height));
}
