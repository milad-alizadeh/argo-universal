import { hasLiquidGlass } from '@repo/kit/native-header';
import { ActionShortcutScope } from '@repo/kit/primitives/actions/action';
import { List } from '@repo/kit/primitives/lists/list';
import { useSidebarGutterHeld } from '@repo/kit/sidebar-gutter';
import { cn } from '@repo/kit/utils';
import type * as React from 'react';
import { type ReactNode, useCallback } from 'react';
import { Platform, View } from 'react-native';
import { useSidebarRows } from '../session-row/session-row-sidebar';
import type { SessionsListEntry } from '../sessions-list-entries';
import { EmptySessionsList } from './empty-sessions-list';
import { listsFlat, searchesAsOneList } from './sessions-list-entries-state';
import { type ListRows, useListRows } from './sessions-list-entry-rows';
import { sessionsListLook } from './sessions-list-look';
import type { SessionsListProps } from './sessions-list-props';
import { useScrolling } from './sessions-list-scrolling';
import { standardTopPadding } from './sessions-list-top-padding';
import {
  useSessionsSelection,
  sessionsListBehaviours,
} from './use-sessions-selection';

function entrySection(entry: SessionsListEntry): string {
  return entry.kind === 'session' ? entry.session.projectId : entry.id;
}

function entryKey(entry: SessionsListEntry): string {
  return entry.id;
}

// Headings and Session rows each reuse their own kind, so a scrolled-in row keeps its mounted components.
function entryKind(entry: SessionsListEntry): SessionsListEntry['kind'] {
  return entry.kind;
}

const fillStyle = { minHeight: 0 };

// Web Session rows measure 40–44px. The compact estimate gives the initial pool room for headers.
const webRowEstimate = 36;

const nativeRowEstimate = 80;

const estimatedItemSize =
  Platform.OS === 'web' ? webRowEstimate : nativeRowEstimate;

const listBehaviour = {
  testID: 'sessions-scroll',
  keyExtractor: entryKey,
  // Rows hold no state of their own, so scrolling reuses them instead of mounting new ones.
  recycleItems: true,
  getItemType: entryKind,
  onEndReachedThreshold: 0.5,
  contentInsetAdjustmentBehavior: 'automatic' as const,
};

// The top fades once content scrolls under the header, unless iOS's glass header shades it; the last rows always sink into the bottom edge.
const sessionsFade = {
  edges: { top: hasLiquidGlass ? 'never' : 'scrolled', bottom: 'always' },
} as const;

function surfaceClassName(glide: boolean): string {
  return cn(
    // iOS keeps this view out of the native tree, so the large title finds the list; the stack paints the page behind it.
    'relative flex-1 overflow-hidden bg-content wide:bg-transparent ios:overflow-visible ios:bg-transparent web:select-none web:**:select-none!',
    // Rows glide to their new places only while the list reorders, never on first load, a tab switch or a scroll.
    glide &&
      'web:[&_[data-testid=sessions-scroll]>div>div>div]:transition-[top,transform] web:[&_[data-testid=sessions-scroll]>div>div>div]:duration-200',
  );
}

interface SessionsListSurfaceProps {
  glide: boolean;
  children: ReactNode;
}

function SessionsListSurface(
  props: SessionsListSurfaceProps,
): React.JSX.Element {
  return (
    <ActionShortcutScope>
      <View className={surfaceClassName(props.glide)} style={fillStyle}>
        {props.children}
      </View>
    </ActionShortcutScope>
  );
}

interface ListChrome {
  empty: React.ReactElement;
  estimatedItemSize: number;
}

function listChrome(props: SessionsListProps): ListChrome {
  return {
    empty: <EmptySessionsList query={props.query} view={props.view} />,
    estimatedItemSize,
  };
}

interface SessionsLegendListProps extends SessionsListProps {
  rows: ListRows;
  onScroll: () => void;
  selection?: React.ComponentProps<typeof List<SessionsListEntry>>['selection'];
  actions?: ReactNode;
}

const searchTopPadding = { ...standardTopPadding, compact: 0 } as const;

function sessionListSection(
  props: SessionsListProps,
): typeof entrySection | undefined {
  return listsFlat(props) ? undefined : entrySection;
}

type SessionListOptions = Pick<
  React.ComponentProps<typeof List<SessionsListEntry>>,
  'appearance' | 'getSectionKey' | 'onPhones' | 'padding' | 'paddingTop'
>;

function sessionListOptions(
  props: SessionsListProps,
  held: boolean,
  sidebar: boolean,
): SessionListOptions {
  return {
    ...sessionsListLook(held ? 'inset' : 'padded'),
    ...(sidebar && { onPhones: undefined }),
    getSectionKey: sessionListSection(props),
    paddingTop: searchesAsOneList(props)
      ? searchTopPadding
      : standardTopPadding,
  };
}

type ReportViewableRows = NonNullable<
  React.ComponentProps<typeof List<SessionsListEntry>>['onViewableItemsChanged']
>;

const viewableRows = { itemVisiblePercentThreshold: 1 };

function SessionsLegendList(props: SessionsLegendListProps): React.JSX.Element {
  const report = props.plugins?.onRowsDrawn;

  const onViewableItemsChanged = useCallback<ReportViewableRows>(
    ({ viewableItems }) => {
      const sessions = viewableItems.flatMap(({ item }) =>
        item.kind === 'session' ? [item.session.sessionId] : [],
      );

      // Legend List can report in its layout effect, before the parent commits the Sessions' Server routing.
      queueMicrotask(() => report?.(sessions));
    },
    [report],
  );

  return (
    <List
      {...listBehaviour}
      {...sessionsFade}
      {...sessionListOptions(props, useSidebarGutterHeld(), useSidebarRows())}
      {...sessionsListBehaviours(props)}
      onScroll={props.onScroll}
      onViewableItemsChanged={report ? onViewableItemsChanged : undefined}
      viewabilityConfig={report ? viewableRows : undefined}
      {...listRows(props.rows)}
      {...listChrome(props)}
    />
  );
}

// The rows' data without the flag that only the surface reads.
function listRows({
  animating: _animating,
  ...rows
}: ListRows): Omit<ListRows, 'animating'> {
  return rows;
}

export function SessionsListContent(
  props: SessionsListProps,
): React.JSX.Element {
  const scrolling = useScrolling();
  const rows = useListRows(props);
  const selection = useSessionsSelection(props);

  return (
    <SessionsListSurface glide={rows.animating && !scrolling.scrolling}>
      <SessionsLegendList
        {...{ ...props, ...selection, rows }}
        onScroll={scrolling.onScroll}
      />
    </SessionsListSurface>
  );
}
