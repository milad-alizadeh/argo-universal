import {
  LegendList,
  type LegendListProps,
  type LegendListRef,
} from '@legendapp/list/react-native';
import { type ReactNode, useCallback, useRef } from 'react';
import { usePushedStickyHeaders } from './pushed-sticky-headers.web';

type ListProps<T> = LegendListProps<T> & {
  ref: (instance: LegendListRef | null) => void;
};

export function LegendListWithStickyHeaders<T>({
  ref,
  ...props
}: ListProps<T>): ReactNode {
  const list = useRef<LegendListRef>(null);

  const attach = useCallback(
    (instance: LegendListRef | null) => {
      list.current = instance;
      ref(instance);
    },
    [ref],
  );

  usePushedStickyHeaders(list, !!props.stickyHeaderIndices?.length);

  return <LegendList {...props} ref={attach} />;
}
