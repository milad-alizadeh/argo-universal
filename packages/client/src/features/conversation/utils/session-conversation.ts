import type {
  Conversation,
  ConversationPartial,
  ConversationStatus,
} from '@repo/contracts';
import { formatCallTime } from '@repo/kit/format-elapsed';
import type {
  ComposerConversation,
  ComposerConversationMutes,
} from '#features/composer';
import type { ConversationEdgeProps } from '../components/conversation-edge/conversation-edge';
import type { ConversationMutes } from '../types/conversation-connection';
import type { ConversationMoment } from './conversation-haptics';

// What the view asks of the App when the person presses something.
export interface SessionConversationActions {
  start: () => void;
  end: (conversationId: string) => void;
  setMicrophoneMuted: (muted: boolean) => void;
  setSpeakerMuted: (muted: boolean) => void;
  // Takes the person to a Session.
  open: (sessionId: string) => void;
}

export interface SessionConversationInput {
  // The Server's standing for the one Conversation, as `conversation.status` and `conversation.watch` give it.
  status: ConversationStatus;
  // The Conversation this App carries, including one it has just begun placing.
  carriedConversationId: string | undefined;
  // The Session the page shows.
  sessionId: string;
  // The time, for the call's timer.
  now: number;
  // What the connection holds muted; the connection is the only owner of it.
  mutes: ConversationMutes;
  // A Session's title as the Sessions list reads it, when it is known.
  titleOf: (sessionId: string) => string | undefined;
  // Answers a press with the phone's haptic for it.
  haptic: (moment: ConversationMoment) => void;
  actions: SessionConversationActions;
}

// Everything a Session page draws of the Conversation.
export interface SessionConversation {
  // The Composer's voice slot: the voice button, End with its mutes, or the pointer; absent with nothing to offer.
  composer: ComposerConversation | undefined;
  // The status along the Composer's top edge, drawn while a call here connects or runs; only in the Session it runs in.
  edge: ConversationEdgeProps | undefined;
  // What is being said now, drawn at the tail of the Feed; only in the Session the call runs in.
  partials: ConversationPartial[];
}

const noPartials: ConversationPartial[] = [];

const fallbackTitle = 'another Session';

// Whether the Composer offers the voice button: Conversations are on and the Conversation provider can start one.
const conversationOffered = (status: ConversationStatus): boolean =>
  status.enabled && status.availability.usable;

// A press is felt first, then asked of the App.
const withHaptic =
  (
    haptic: SessionConversationInput['haptic'],
    moment: ConversationMoment,
    press: () => void,
  ) =>
  (): void => {
    haptic(moment);
    press();
  };

function mutesOf({
  mutes,
  actions,
  haptic,
}: SessionConversationInput): ComposerConversationMutes {
  const microphoneMuted = !mutes.microphone;

  // The microphone's mute is the one the person feels; the speaker's has no haptic in the research's table.
  return {
    ...mutes,
    onMicrophone: withHaptic(haptic, microphoneMuted ? 'mute' : 'unmute', () =>
      actions.setMicrophoneMuted(microphoneMuted),
    ),
    onSpeaker: () => actions.setSpeakerMuted(!mutes.speaker),
  };
}

// The call runs in another Session: the slot names it and takes the person there.
const elsewhereOf = (
  call: Conversation,
  input: NewSessionConversationInput,
): ComposerConversation => ({
  kind: 'elsewhere',
  title: input.titleOf(call.sessionId) ?? fallbackTitle,
  onOpen: () => input.actions.open(call.sessionId),
});

// The call runs here: End, with the mutes once it is connected.
function hereSlotOf(
  call: Conversation,
  input: SessionConversationInput,
): ComposerConversation {
  const onEnd = withHaptic(input.haptic, 'end', () =>
    input.actions.end(call.conversationId),
  );

  return call.status === 'connected'
    ? { kind: 'connected', onEnd, mutes: mutesOf(input) }
    : { kind: 'connecting', onEnd };
}

// No call runs: the voice button while one can start, and nothing otherwise.
const idleSlotOf = (
  input: NewSessionConversationInput,
): ComposerConversation | undefined =>
  conversationOffered(input.status)
    ? {
        kind: 'start',
        onStart: withHaptic(input.haptic, 'start', input.actions.start),
      }
    : undefined;

// The Composer's one voice slot, resolved here so the Composer only draws it.
function composerOf(
  input: SessionConversationInput,
  here: Conversation | undefined,
): ComposerConversation | undefined {
  const { conversation: call } = input.status;

  if (!call) return idleSlotOf(input);

  if (here) return hereSlotOf(here, input);

  return call.sessionId === input.sessionId
    ? undefined
    : elsewhereOf(call, input);
}

// What New Session needs for its slot: there is no Session yet, so nothing runs here and nothing is muted.
export type NewSessionConversationInput = Pick<
  SessionConversationInput,
  'status' | 'titleOf' | 'haptic'
> & {
  actions: Pick<SessionConversationActions, 'start' | 'open'>;
};

// New Session's voice slot: the voice button, or the pointer to a call that runs in a Session.
export function newSessionConversation(
  input: NewSessionConversationInput,
): ComposerConversation | undefined {
  const { conversation: call } = input.status;

  return call ? elsewhereOf(call, input) : idleSlotOf(input);
}

function edgeOf(
  here: Conversation | undefined,
  input: SessionConversationInput,
): ConversationEdgeProps | undefined {
  return (
    here && {
      call: { ...here, microphoneMuted: input.mutes.microphone },
      elapsed: formatCallTime(here.startedAt, input.now),
    }
  );
}

/*
 * A Session's view of the Conversation: one answer, from the Server's status and the Session the page shows, to "is the
 * call here, elsewhere or none" and to everything drawn from it: the Composer's voice button, mutes and pointer, the
 * status along its edge, and the words being said. Mutes are read from the connection and never written by a page.
 */
export function sessionConversation(
  input: SessionConversationInput,
): SessionConversation {
  const {
    status: { conversation: call },
    sessionId,
    carriedConversationId,
  } = input;

  const here =
    call?.sessionId === sessionId &&
    call.conversationId === carriedConversationId
      ? call
      : undefined;

  return {
    composer: composerOf(input, here),
    edge: edgeOf(here, input),
    partials: here ? input.status.partials : noPartials,
  };
}

// What the Composer's field says while a call runs here: it invites typing as well as talking once connected.
const placeholders: Partial<Record<ComposerConversation['kind'], string>> = {
  connecting: 'Connecting…',
  connected: 'Type, or keep talking',
};

export const conversationPlaceholder = (
  conversation: ComposerConversation | undefined,
): string | undefined => conversation && placeholders[conversation.kind];
