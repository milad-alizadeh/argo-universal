import type { SpacingStep } from '@repo/contracts/kit-tokens';
import type { ReactNode, Ref } from 'react';
import type { ListSelection } from '../../../list-context';
import type { PhoneOverrides } from '../../../list-look';
import type { ListRef } from '../../../list-ref';
import type { ScrollFadeListProps } from '../../../scroll-fade/scroll-fade-list-props';
import type { SizeClassValue } from '../../../use-size-class/size-class-value';
import type { KitDrawingWrapper } from '../../../wrapped-component';
import type { KitProps } from '../../kit-props';
import type { ListEntry } from './list-entries';

// Kit-only: scrolling, padding, accessibility, content lanes and section grouping.
export type ListProps<Item> = KitProps<'List', string, ReactNode, Item> &
  Pick<
    ScrollFadeListProps<Item>,
    | 'refreshControl'
    | 'keyExtractor'
    | 'getItemType'
    | 'getFixedItemSize'
    | 'extraData'
    | 'recycleItems'
    | 'onEndReached'
    | 'onEndReachedThreshold'
    | 'onScroll'
    | 'viewabilityConfig'
    | 'onViewableItemsChanged'
    | 'estimatedItemSize'
    | 'contentInsetAdjustmentBehavior'
    | 'edges'
    | 'maxHeight'
    | 'fitHeight'
    | 'testID'
    | 'depth'
    | 'inset'
    | 'initialScrollAtEnd'
    | 'alignItemsAtEnd'
    | 'maintainScrollAtEnd'
    | 'maintainVisibleContentPosition'
    | 'onStartReached'
    | 'drawDistance'
    | 'stickyHeaderIndices'
    | 'alwaysRender'
    | 'keyboardDismissMode'
    | 'keyboardShouldPersistTaps'
  > & {
    ref?: Ref<ListRef>;
    /*
     * Kit-only: how a List is given its rows. `items` with `renderItem` is a flat run of rows. `entries` with
     * `renderEntry` is rows and Sections as flat data, the structure `children` would spell, read the same way. Give
     * `children` only when neither is: they are what a hand-written screen writes.
     */
    entries?: readonly ListEntry<Item>[];
    renderEntry?: (item: Item, index: number) => ReactNode;
    header?: ReactNode;
    endContent?: ReactNode;
    startContent?: ReactNode;
    paddingBottom?: SizeClassValue<SpacingStep>;
    accessibilityRole?: 'list' | 'radiogroup';
    accessibilityLabel?: string;
    fit?: boolean;
    // Kit-only: the rows sit apart, as tiles, on the web; a drawn tree's rails run across the gaps.
    rowsApart?: boolean;
    // Kit-only: what the phones draw in place of `appearance` and `padding`, so a caller never asks the platform.
    onPhones?: PhoneOverrides;
    // The header scrolls sideways and runs to the List's edges; it is drawn as a `ListHeaderRow`, which takes the gutter.
    headerBleeds?: boolean;
    padding?: SizeClassValue<SpacingStep>;
    paddingTop?: SizeClassValue<SpacingStep>;
    getSelectionId?: (item: Item) => string | undefined;
    getSectionKey?: (item: Item) => string | undefined;
    /*
     * Kit-only: the List is a board, as the Board draws it. Its lanes draw at every width, and each row, by id, moves
     * only to another Section whose id it names; a row it does not name moves nowhere.
     */
    moveTargets?: ReadonlyMap<string, readonly string[]>;
  };

// Only a List of children in a column or lanes moves its rows: an `items` List's rows have no ids, and a grid or shelf flows its rows where no drag measures them.
export type MovesOrItems =
  | { items?: undefined; layout?: 'list' | 'lanes'; direction?: 'vertical' }
  | { onMove?: undefined };

// Kit-only: native selection and controlled section expansion.
export type ListSectionProps = KitProps<'List.Section'> &
  ListSelection & {
    count?: number;
    wrapDrawing?: KitDrawingWrapper;
    tone?: 'danger';
    isExpanded?: boolean;
    onExpandedChange?: (expanded: boolean) => void;
  };
