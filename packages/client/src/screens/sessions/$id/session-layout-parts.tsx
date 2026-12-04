import type * as React from 'react';
import { conversationIsOpenHere } from '#features/composer';
import {
  ArchivedBanner,
  SessionBandClaim,
  TerminalSignIn,
  type SessionPanels,
} from '#features/sessions';
import type { SessionLayout } from '#lib/product/session-layout';
import { sessionWorkbench } from './sections/session-sections';
import { phoneChangesPill, sessionFeed } from './session-changes-pill';
import { SessionComposer } from './session-composer';
import type { OpenSessionViewProps } from './session-detail-view';

// The Session bar's lines are Workbench cards, in the column on a wide window and in the Workbench sheet on a phone.
export const sessionParts = (
  props: OpenSessionViewProps,
  panels: SessionPanels,
  wide: boolean,
): React.ComponentProps<typeof SessionLayout> => {
  const conversation = props.composer.conversation;
  const draft = hasDraft(props);

  return {
    header: bandClaim(props, panels),
    feed: sessionFeed(props, panels, wide),
    composer: sessionBottom(props, phoneChangesPill(props, panels, wide)),
    conversation:
      draft && conversationIsOpenHere(conversation) ? conversation : undefined,
    panel: props.signInTerminal && <TerminalSignIn {...props.signInTerminal} />,
    onDropFiles: draft ? props.onDropFiles : undefined,
  };
};

const bandClaim = (
  props: OpenSessionViewProps,
  panels: SessionPanels,
): React.JSX.Element => (
  <SessionBandClaim
    {...props.header}
    workbench={sessionWorkbench(props, panels, props.bar)}
  />
);

const hasDraft = (props: OpenSessionViewProps): boolean => !props.archived;

function sessionBottom(
  props: OpenSessionViewProps,
  phonePill: React.ReactNode,
): React.ReactNode {
  if (props.archived) return <ArchivedBanner />;

  return <SessionComposer {...props} phonePill={phonePill} />;
}
