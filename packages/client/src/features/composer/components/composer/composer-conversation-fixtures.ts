import type { ChangesSummary } from '@repo/contracts';
import type { ComposerMockProps } from '../../../../../mocks/composer-mock';
import { readyComposer, startedSessionComposer } from './composer-fixtures';

type ComposerFixture = Omit<
  ComposerMockProps,
  | 'onDraftChange'
  | 'onAttachImages'
  | 'onAttachCamera'
  | 'onAttachFiles'
  | 'onCreateGoal'
  | 'onSend'
  | 'onStop'
>;

const noop = (): void => {};

const callMutes = {
  microphone: false,
  speaker: false,
  onMicrophone: noop,
  onSpeaker: noop,
};

// No call, a usable Conversation provider and an empty draft: the voice button, Send's circle with the five bars.
export const conversationReadyComposer = {
  ...startedSessionComposer,
  conversation: { kind: 'start', onStart: noop },
} satisfies ComposerFixture;

// The call is connecting: End shows at once, and the field says so.
export const conversationConnectingComposer = {
  ...startedSessionComposer,
  placeholder: 'Connecting…',
  conversation: { kind: 'connecting', onEnd: noop },
} satisfies ComposerFixture;

// A connected call: the mic and speaker buttons beside End, and the field invites typing as well as talking.
export const conversationComposer = {
  ...startedSessionComposer,
  placeholder: 'Type, or keep talking',
  conversation: { kind: 'connected', onEnd: noop, mutes: callMutes },
} satisfies ComposerFixture;

const mutedCall = (microphone: boolean, speaker: boolean): ComposerFixture => ({
  ...conversationComposer,
  conversation: {
    kind: 'connected',
    onEnd: noop,
    mutes: { ...callMutes, microphone, speaker },
  },
});

// The microphone is muted: its button reads red, with the slashed glyph.
export const conversationMicMutedComposer = mutedCall(true, false);

// The speaker is muted: its button reads red, with the slashed glyph.
export const conversationSpeakerMutedComposer = mutedCall(false, true);

// Both muted: both buttons read red; End keeps its look.
export const conversationBothMutedComposer = mutedCall(true, true);

// Text in the draft on a call: the primary button is Send, and End waits until the draft is empty again.
export const conversationDraftComposer = {
  ...conversationComposer,
  draft: readyComposer.draft,
} satisfies ComposerFixture;

// The call runs in another Session: the voice button's place holds a round button with a live dot that takes the person there.
export const callElsewhereComposer = {
  ...startedSessionComposer,
  conversation: {
    kind: 'elsewhere',
    title: 'Fix flaky Feed sync test',
    onOpen: noop,
  },
} satisfies ComposerFixture;

// A Checkout with changes to show: what the Session's layout hands the Composer for its tray.
export const conversationChangesSummary = {
  files: 24,
  additions: 12_000,
  deletions: 400,
} satisfies ChangesSummary;

// A connected call with no Todos, so Changes takes the tray's one row.
export const conversationWithoutPlanComposer = {
  ...conversationComposer,
  status: { plan: [] },
} satisfies ComposerFixture;
