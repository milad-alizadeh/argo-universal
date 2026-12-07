import { ScreenStackHeader } from '@repo/kit/primitives/scaffolds/screen';
import type * as React from 'react';
import { EmptySessionOpening } from './opening';
import { SessionNewView } from './session-new-view';

export interface SessionNewScreenProps {
  // The Project whose heading + opened this page.
  projectId?: string;
  // The Composer text a Plugin opened this page with, in place of the kept draft.
  draft?: string;
  // Opened to start a Conversation at once, as the App Shortcut does.
  conversationRequested?: boolean;
}

export function SessionNewScreen({
  projectId,
  draft,
  conversationRequested = false,
}: SessionNewScreenProps): React.JSX.Element {
  // The header stays empty until the first prompt starts the Session and gives it a title.
  return (
    <>
      <ScreenStackHeader />
      <EmptySessionOpening
        projectId={projectId}
        draft={draft}
        conversationRequested={conversationRequested}
      >
        {(props) => <SessionNewView {...props} />}
      </EmptySessionOpening>
    </>
  );
}
