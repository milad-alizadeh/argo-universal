import type { OnViewableItemsChanged } from '@legendapp/list/react-native';
import { createContext, useCallback, useState } from 'react';

interface TileViewport {
  indices: ReadonlySet<number>;
  listId: string;
}

export const TileVisibility = createContext<TileViewport>({
  indices: new Set(),
  listId: '',
});

interface Visibility<Item> {
  indices: ReadonlySet<number>;
  update: NonNullable<OnViewableItemsChanged<Item>>;
}

export function useTileVisibility<Item>(): Visibility<Item> {
  const [indices, setIndices] = useState<ReadonlySet<number>>(new Set());

  const update = useCallback<NonNullable<OnViewableItemsChanged<Item>>>(
    ({ viewableItems }) => {
      setIndices(new Set(viewableItems.map((item) => item.index)));
    },
    [],
  );

  return { indices, update };
}
