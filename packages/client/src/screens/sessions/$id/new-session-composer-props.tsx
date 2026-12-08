import type * as React from 'react';
import type {
  ComposerProps,
  ComposerConfigurationProps,
} from '#features/composer';
import { ConfigurationStatus, SessionCallout } from '#features/sessions';
import { newSessionQuestion } from '#lib/product/new-session-question';
import { composerDraftProps } from './new-session-draft';
import type { ReadySessionNewViewProps } from './session-new-view';

// A Send held by a failed open presents a phone's dismissed sheet again.
const calloutOf = ({
  callout,
  opening,
}: ReadySessionNewViewProps): React.ReactNode =>
  callout && <SessionCallout key={String(opening)} {...callout} />;

// A wide window already asks the question as the page's heading, so only a phone's empty field asks it.
const placeholderOf = (wide: boolean): string | undefined =>
  wide ? undefined : newSessionQuestion;

export const promptComposerProps = (
  props: ReadySessionNewViewProps,
  wide: boolean,
): ComposerProps => ({
  ...composerDraftProps(props),
  slashCommands: props.slashCommands,
  status: props.status,
  ...attachOf(props),
  onSend: props.onSend,
  onStopSending: props.onStopSending,
  configuration: configurationOf(props),
  placeholder: placeholderOf(wide),
  sendable: props.canOpen,
  callout: props.calloutInConfiguration ? undefined : calloutOf(props),
  conversation: props.conversation,
  screenShare: props.screenShare,
  ...attachmentErrorOf(props),
});

const attachOf = ({
  onAttachCamera,
  onAttachImages,
  onAttachFiles,
}: ReadySessionNewViewProps): Pick<
  ComposerProps,
  'onAttachCamera' | 'onAttachImages' | 'onAttachFiles'
> => ({ onAttachCamera, onAttachImages, onAttachFiles });

const attachmentErrorOf = (
  props: ReadySessionNewViewProps,
): Pick<ComposerProps, 'error' | 'errorKey'> => ({
  error: props.attachmentError,
  errorKey: props.attachmentErrorKey,
});

const choicesOf = (
  props: ReadySessionNewViewProps,
): ComposerConfigurationProps['agentChoices'] =>
  props.opening
    ? undefined
    : {
        agents: props.agents,
        onChange: props.onAgentChange,
        onAdd: props.onAddAgents,
      };

const statusOf = (
  props: ReadySessionNewViewProps,
): ComposerConfigurationProps['status'] =>
  props.calloutInConfiguration && props.callout ? (
    <ConfigurationStatus {...props.callout} />
  ) : undefined;

const configurationOf = (
  props: ReadySessionNewViewProps,
): ComposerConfigurationProps => ({
  ...props.configuration,
  agentChoices: choicesOf(props),
  status: statusOf(props),
});
