import type { LegendListRef } from '@legendapp/list/react-native';
import { isLegendList, type ListRef } from '@repo/kit/primitives/lists/list';
import { type RefObject, useCallback, useRef } from 'react';
import { headerKey } from '../../view/changes-items';
import type { OpenFiles } from './use-open-files';

export interface FoldScroll {
  ref: RefObject<ListRef | null>;
  setOpen: OpenFiles['setOpen'];
}

// The header stuck to the list's top, scrolled past its own place in the list.
function isStuck(list: LegendListRef, path: string): boolean {
  const { activeStickyIndex, indexByKey, positionByKey, scroll } =
    list.getState();

  const key = headerKey(path);
  const top = positionByKey(key);

  return (
    indexByKey(key) === activeStickyIndex && top !== undefined && top < scroll
  );
}

const listWithStuckHeader = (
  list: ListRef | null,
  path: string,
): LegendListRef | undefined =>
  list && isLegendList(list) && isStuck(list, path) ? list : undefined;

/*
 * A file that folds while its header is stuck would drop the reader somewhere in the files below, so the list first
 * scrolls back to that header, where the reader can watch it go, and the file folds once the header is in its own
 * place. Everything above that header stays put, so its place is the same before and after the fold.
 */
export function useFoldScroll(setOpen: OpenFiles['setOpen']): FoldScroll {
  const ref = useRef<ListRef>(null);

  const setFoldOpen = useCallback<OpenFiles['setOpen']>(
    (path, open) => {
      const stuck = open ? undefined : listWithStuckHeader(ref.current, path);

      if (!stuck) {
        setOpen(path, open);

        return;
      }

      // At the list's own pace, so the reader sees where it goes; the file folds once the scroll settles, however it ends.
      void stuck
        .scrollToKey({ key: headerKey(path), animated: true })
        .finally(() => setOpen(path, open));
    },
    [setOpen],
  );

  return { ref, setOpen: setFoldOpen };
}
