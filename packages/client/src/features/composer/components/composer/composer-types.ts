import type { SlashCommand } from '@repo/contracts';
import type {
  RichTextareaHandle,
  SuggestionResource,
  SuggestionSource,
} from '@repo/kit/primitives/controls/rich-textarea';
import type { TrayEntryPlace } from '@repo/kit/primitives/status/pill';
import type { ReactNode, RefCallback } from 'react';
import type {
  ElicitationFormProps,
  PermissionRequestProps,
} from '#features/requests';
import type { SessionMoment } from '../../../../lib/product/haptics/session-haptics';
import type { ComposerAttachment } from '../composer-attachment-card/composer-attachment-card';
import type { ComposerConfigurationProps } from '../composer-configuration/composer-configuration';
import type { ComposerStatusProps } from '../composer-status/composer-status';
import type { PromptQueueProps } from '../prompt-queue/prompt-queue';
import type { WrittenPlanValue } from '../written-plan/written-plan';

export interface ComposerDraft {
  text: string;
  attachments: ComposerAttachment[];
  // The chosen suggestions' resources whose text is still written; left out when there are none.
  resources?: readonly SuggestionResource[];
}

// The mic and speaker buttons of a connected call: what each holds now and what pressing it asks.
export interface ComposerConversationMutes {
  microphone: boolean;
  speaker: boolean;
  onMicrophone: () => void;
  onSpeaker: () => void;
}

// The call runs in another Session: the pointer that names it and takes the person there.
export interface ComposerConversationElsewhere {
  kind: 'elsewhere';
  // The Session the call is attached to.
  title: string;
  onOpen: () => void;
}

interface ComposerConversationEdge {
  edge?: ReactNode;
  announcement?: ReactNode;
  // Reads the current audio level when the web glow draws a frame.
  level?: () => number;
}

/*
 * The Composer's voice slot, already resolved by the voice module: the voice button while no call runs and one can
 * start, End while a call connects or runs here, with the mutes once it is connected, or the pointer to a call in
 * another Session. Absent from the props while there is nothing to offer. Text in the draft still wins: Send.
 */
export type ComposerConversation =
  | { kind: 'start'; onStart: () => void }
  | (ComposerConversationEdge & { kind: 'connecting'; onEnd: () => void })
  | (ComposerConversationEdge & {
      kind: 'connected';
      onEnd: () => void;
      mutes: ComposerConversationMutes;
    })
  | ComposerConversationElsewhere;

export type SendState =
  | 'stop'
  | 'sending'
  | 'ready'
  | 'blocked'
  | 'conversation'
  | 'connecting'
  | 'end';

export interface ComposerProps {
  draft: ComposerDraft;
  promptQueue?: PromptQueueProps;
  queueEdit?: { id: string; cancel: () => void };
  queueWhileRunning?: boolean;
  followUpSuggestion?: {
    sessionId: string;
    turnId: string;
    text: string | null;
    enabled?: boolean;
    dismissed?: boolean;
    onDismiss?: () => void;
  };
  slashCommands?: readonly SlashCommand[];
  // Sources after the Agent's Slash commands, in the order their results are grouped.
  suggestionSources?: readonly SuggestionSource[];
  permissionRequest?: PermissionRequestProps;
  // An open Elicitation, in the request's tray on a wide window and a sheet on a phone; a Permission request takes its place while one is open.
  elicitation?: ElicitationFormProps;
  // A Session's sign-in or launch callout, in the request's tray; a request takes its place while one is open.
  callout?: ReactNode;
  writtenPlan?: WrittenPlanValue;
  /*
   * The Checkout's changes, drawn where the tray puts it: riding the Todos row, or taking a row of its own.
   * The Composer owns the placing, so the caller need not know what else the tray holds.
   */
  changes?: (place: TrayEntryPlace) => ReactNode;
  onDraftChange: (draft: ComposerDraft) => void;
  onAttachImages: () => void;
  onAttachCamera?: () => void;
  onAttachFiles?: () => void;
  onCreateGoal?: () => void;
  // Sharing this Device's screen; absent where the Device cannot share it.
  screenShare?: ComposerScreenShare;
  onSend: (draft: ComposerDraft) => void;
  onSteer?: (draft: ComposerDraft) => void;
  onStop?: () => void;
  // A sent draft waits on a start that runs long: the one button is Stop, which stops waiting, even while the Composer stands still.
  onStopSending?: () => void;
  // Plays Send's and Stop's haptics; the phone's own, unless a test listens.
  haptic?: (moment: SessionMoment) => void;
  configuration?: ComposerConfigurationProps;
  status?: ComposerStatusProps;
  placeholder?: string;
  sending?: boolean;
  disabled?: boolean;
  sendable?: boolean;
  // Absent where Conversations are not offered.
  conversation?: ComposerConversation;
  error?: string;
  errorKey?: string;
}

export interface ComposerLayout {
  props: ComposerProps;
  composerId: string;
  // The message field, for choices that write into it.
  field: {
    attach: RefCallback<RichTextareaHandle>;
    focus: () => void;
    insertWord: (word: string) => void;
  };
  wide: boolean;
  inactive: boolean;
  configurationInactive: boolean;
  sendState: SendState;
  // The pointer to a call in another Session, while it takes the primary slot instead of a button.
  callPointer: ComposerConversationElsewhere | undefined;
  send: () => void;
  modifiedSend: () => void;
}

interface ComposerScreenShare {
  // This Device shares its screen with this Session.
  sharing: boolean;
  // This Device shares its screen with any Session, so every Composer shows it and can stop it.
  active: boolean;
  // Absent where no Session exists yet to share with.
  onStart?: () => void;
  onStop: () => void;
}
