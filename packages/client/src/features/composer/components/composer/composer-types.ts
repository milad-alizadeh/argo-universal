import type { SlashCommand } from '@repo/contracts';
import type {
  RichTextareaHandle,
  SuggestionResource,
  SuggestionSource,
} from '@repo/kit/primitives/controls/rich-textarea';
import type { ReactNode, RefCallback } from 'react';
import type {
  ElicitationFormProps,
  PermissionRequestProps,
} from '#features/requests';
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

// How a call here is drawn on the Composer. A wide window has the band; a phone has the light and the timer.
export interface ComposerCallDrawings {
  // A drawing of the call along the card's top edge, above the text box.
  edge?: ReactNode;
  // A drawing of the call round the card's whole edge, laid over the card and taking no touches.
  rim?: ReactNode;
  // The call's timer, beside the microphone's button.
  clock?: ReactNode;
}

// The call runs in another Session: the pointer that names it and takes the person there.
export interface ComposerConversationElsewhere {
  kind: 'elsewhere';
  // The Session the call is attached to.
  title: string;
  onOpen: () => void;
}

/*
 * The Composer's voice slot, already resolved by the voice module: the voice button while no call runs and one can
 * start, End while a call connects or runs here, with the mutes once it is connected, or the pointer to a call in
 * another Session. Absent from the props while there is nothing to offer. Text in the draft still wins: Send.
 */
export type ComposerConversation =
  | { kind: 'start'; onStart: () => void }
  | ({ kind: 'connecting'; onEnd: () => void } & ComposerCallDrawings)
  | ({
      kind: 'connected';
      onEnd: () => void;
      mutes: ComposerConversationMutes;
    } & ComposerCallDrawings)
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
  phonePill?: ReactNode;
  onDraftChange: (draft: ComposerDraft) => void;
  onAttachImages: () => void;
  onAttachCamera?: () => void;
  onAttachFiles?: () => void;
  onCreateGoal?: () => void;
  onSend: (draft: ComposerDraft) => void;
  onSteer?: (draft: ComposerDraft) => void;
  onStop?: () => void;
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
