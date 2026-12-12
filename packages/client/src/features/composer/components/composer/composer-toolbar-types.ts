import type { ComposerLayout, ComposerProps } from './composer-types';

export type AttachLayout = Pick<
  ComposerLayout,
  'wide' | 'inactive' | 'field'
> & {
  props: Pick<
    ComposerProps,
    | 'configuration'
    | 'queueEdit'
    | 'onAttachImages'
    | 'onAttachCamera'
    | 'onAttachFiles'
    | 'slashCommands'
    | 'onCreateGoal'
    | 'screenShare'
  >;
};

export type AgentControlLayout = Pick<
  ComposerLayout,
  'configurationInactive' | 'wide'
> & { props: Pick<ComposerProps, 'configuration' | 'status'> };

export type PhoneStatusLayout = Pick<ComposerLayout, 'wide' | 'inactive'> & {
  props: Pick<ComposerProps, 'status' | 'configuration'>;
};

export type ConfigurationActionsLayout = Pick<
  ComposerLayout,
  'inactive' | 'wide'
> & {
  props: Pick<ComposerProps, 'configuration' | 'queueEdit'>;
};

export type SendLayout = Pick<
  ComposerLayout,
  'sendState' | 'callPointer' | 'send' | 'wide'
> & {
  props: Pick<
    ComposerProps,
    | 'disabled'
    | 'onStop'
    | 'onStopSending'
    | 'haptic'
    | 'queueWhileRunning'
    | 'configuration'
    | 'queueEdit'
    | 'draft'
    | 'conversation'
  >;
};

export type LeftControlsLayout = AttachLayout &
  AgentControlLayout &
  PhoneStatusLayout;

export type RightControlsLayout = ConfigurationActionsLayout &
  SendLayout &
  Pick<ComposerLayout, 'wide'>;

export type ToolbarLayout = LeftControlsLayout & RightControlsLayout;
