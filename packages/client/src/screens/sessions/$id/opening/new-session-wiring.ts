import type { UsageLimitsRead } from '#features/agents';
import type { ComposerConversation, ComposerProps } from '#features/composer';
import type { useSessionOptions, SessionCallouts } from '#features/sessions';
import type { Navigate } from '#lib/product/navigation/navigation';
import type { ReadySessionNewViewProps } from '../session-new-view';
import type { NewSessionData } from './use-new-session-data';
import type { AttachmentDraft, SessionOpening } from './use-session-opening';

export interface NewSessionWiring {
  discovery?: ReturnType<typeof useSessionOptions>;
  configuration?: Pick<
    ReadySessionNewViewProps['configuration'],
    'configOptions' | 'onConfigChange' | 'opening'
  >;
  servers: Pick<
    ReadySessionNewViewProps,
    'servers' | 'serverId' | 'onServerChange'
  >;
  data: NewSessionData;
  // The chosen Agent's Usage limits, followed as the choice changes.
  usageLimits: UsageLimitsRead;
  connected: boolean;
  navigate: Navigate;
  attachmentDraft: AttachmentDraft;
  sessionOpening: SessionOpening;
  // The voice button, or the pointer to a running call; absent where the App carries no audio.
  conversation: ComposerConversation | undefined;
  // A Screen share running from this Device, so the page shows it and can stop it.
  screenShare: ComposerProps['screenShare'];
  callout: SessionCallouts;
}

export type ReadyProps<Key extends keyof ReadySessionNewViewProps> = Pick<
  ReadySessionNewViewProps,
  Key
>;
