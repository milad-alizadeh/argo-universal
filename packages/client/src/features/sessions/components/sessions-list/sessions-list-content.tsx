import { hasLiquidGlass } from '@repo/kit/native-header';
import { ActionShortcutScope } from '@repo/kit/primitives/actions/action';
import { List } from '@repo/kit/primitives/lists/list';
import { useSidebarGutterHeld } from '@repo/kit/sidebar-gutter';
import type * as React from 'react';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useSidebarRows } from '../session-row/session-row-sidebar';
import type { SessionsListEntry } from '../sessions-list-entries';
import { EmptySessionsList } from './empty-sessions-list';
import { DrawnRows } from './sessions-list-drawn-rows';
import { listsFlat, searchesAsOneList } from './sessions-list-entries-state';
import { type ListRows, useListRows } from './sessions-list-entry-rows';
import { sessionsListLook } from './sessions-list-look';
import type { SessionsListProps } from './sessions-list-props';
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

// A Session row and its spacing below.
const estimatedItemSize = 80;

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

// iOS keeps this view out of the native tree so the large title finds the list.
const surfaceClassName =
  'relative flex-1 overflow-hidden bg-content wide:bg-transparent ios:overflow-visible ios:bg-transparent web:select-none web:**:select-none!';

function SessionsListSurface(props: {
  children: ReactNode;
}): React.JSX.Element {
  return (
    <ActionShortcutScope>
      <View className={surfaceClassName} style={fillStyle}>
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
    empty: (
      <EmptySessionsList
        query={props.query}
        view={props.view}
        serverUnavailable={props.serverUnavailable}
      />
    ),
    estimatedItemSize,
  };
}

interface SessionsLegendListProps extends SessionsListProps {
  rows: ListRows;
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

function SessionsLegendList(props: SessionsLegendListProps): React.JSX.Element {
  return (
    <List
      {...listBehaviour}
      {...sessionsFade}
      {...sessionListOptions(props, useSidebarGutterHeld(), useSidebarRows())}
      {...sessionsListBehaviours(props)}
      header={props.header}
      headerBleeds={props.header !== undefined}
      {...props.rows}
      {...listChrome(props)}
    />
  );
}

export function SessionsListContent(
  props: SessionsListProps,
): React.JSX.Element {
  const rows = useListRows(props);
  const selection = useSessionsSelection(props);

  return (
    <SessionsListSurface>
      <DrawnRows onRowsDrawn={props.plugins?.onRowsDrawn}>
        <SessionsLegendList {...{ ...props, ...selection, rows }} />
      </DrawnRows>
    </SessionsListSurface>
  );
}
