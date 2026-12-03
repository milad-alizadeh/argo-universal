import { ListPlaceContext } from '@repo/kit/list-place';
import { NativeSidebarHeader } from '@repo/kit/native-sidebar';
import { use } from 'react';
import type * as React from 'react';
import { SidebarRowsProvider } from '../session-row/session-row-sidebar';
import { SessionsListContent } from './sessions-list-content';
import type { SessionsListProps } from './sessions-list-props';

export type { SessionsListProps } from './sessions-list-props';

export function SessionsList(props: SessionsListProps): React.JSX.Element {
  if (use(NativeSidebarHeader)) {
    return (
      <ListPlaceContext value="sidebar">
        <SidebarRowsProvider value>
          <SessionsListContent {...props} />
        </SidebarRowsProvider>
      </ListPlaceContext>
    );
  }

  return <SessionsListContent {...props} />;
}
