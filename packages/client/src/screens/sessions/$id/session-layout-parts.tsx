import type * as React from 'react';
import { conversationIsOpenHere } from '#features/composer';
import type { ComposerProps } from '#features/composer';
import {
  ArchivedBanner,
  SessionBandClaim,
  TerminalSignIn,
  type SessionPanels,
  type SessionWorkbench,
} from '#features/sessions';
import type { SessionLayout } from '#lib/product/session-layout';
import { sessionChanges, sessionFeed } from './session-changes-entry';
import { SessionComposer } from './session-composer';
import type { OpenSessionViewProps } from './session-detail-view';

// What the page holds for the Session's layout: the Inspector's tabs and the Workbench the band claims.
interface PageHolds {
  panels: SessionPanels;
  workbench: SessionWorkbench;
}

// The Session bar's lines are Workbench cards, in the column on a wide window and in the Workbench sheet on a phone.
export const sessionParts = (
  props: OpenSessionViewProps,
  { panels, workbench }: PageHolds,
): React.ComponentProps<typeof SessionLayout> => {
  const conversation = props.composer.conversation;
  const draft = hasDraft(props);

  return {
    header: bandClaim(props, workbench),
    feed: sessionFeed(props),
    composer: sessionBottom(props, sessionChanges(props, panels)),
    conversation:
      draft && conversationIsOpenHere(conversation) ? conversation : undefined,
    panel: props.signInTerminal && <TerminalSignIn {...props.signInTerminal} />,
    onDropFiles: draft ? props.onDropFiles : undefined,
  };
};

const bandClaim = (
  props: OpenSessionViewProps,
  workbench: SessionWorkbench,
): React.JSX.Element => (
  <SessionBandClaim {...props.header} workbench={workbench} />
);

const hasDraft = (props: OpenSessionViewProps): boolean => !props.archived;

function sessionBottom(
  props: OpenSessionViewProps,
  changes: ComposerProps['changes'],
): React.ReactNode {
  if (props.archived)
    return (
      <ArchivedBanner
        restoring={props.unarchive?.restoring}
        onUnarchive={props.unarchive?.onUnarchive}
      />
    );

  return <SessionComposer {...props} changes={changes} />;
}
