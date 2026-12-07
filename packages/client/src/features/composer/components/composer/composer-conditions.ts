import { attachmentLimitBytes } from '@repo/contracts';
import { conversationIsOpenHere } from './composer-edge';
import type {
  ComposerProps,
  ComposerDraft,
  ComposerConversation,
  ComposerConversationElsewhere,
  SendState,
} from './composer-types';

function hasOversizedAttachment(props: ComposerProps): boolean {
  return oversizedAttachments(props.draft.attachments).length > 0;
}

export function oversizedAttachments(
  attachments: ComposerProps['draft']['attachments'],
): ComposerProps['draft']['attachments'] {
  return attachments.filter(
    ({ bytes, mimeType }) => bytes > attachmentLimitBytes(mimeType),
  );
}

export function isInactive(props: ComposerProps): boolean {
  return Boolean(props.sending || props.disabled);
}

export function isConfigurationInactive(props: ComposerProps): boolean {
  return Boolean(props.sending || props.disabled);
}

function isSendReady(props: ComposerProps): boolean {
  return (
    canSubmit(props) && (hasDraftContent(props) || sendResumesQueue(props))
  );
}

function canSubmit(props: ComposerProps): boolean {
  return editableForSend(props) && !hasOversizedAttachment(props);
}

function editableForSend(props: ComposerProps): boolean {
  return !isInactive(props) && isConnectionSendable(props);
}

// Mirror what is visibly in the message field, even before whitespace is sendable.
export const conversationHasDraft = (draft: ComposerDraft): boolean =>
  draft.text.length > 0 || draft.attachments.length > 0;

// A call open here with nothing written: End and the microphone stand beside the field, and the keyboard leaves its size alone.
export const callStandsBesideField = ({
  conversation,
  draft,
}: Pick<ComposerProps, 'conversation' | 'draft'>): boolean =>
  conversationIsOpenHere(conversation) && !conversationHasDraft(draft);

function hasDraftContent({ draft }: Pick<ComposerProps, 'draft'>): boolean {
  return draft.text.trim().length > 0 || draft.attachments.length > 0;
}

// With the queue paused and nothing written, Send resumes it, so its first Queued Prompt goes next.
export function sendResumesQueue(props: ComposerProps): boolean {
  return hasPausedQueue(props) && isEmptyDraft(props);
}

function hasPausedQueue({ promptQueue }: ComposerProps): boolean {
  if (!promptQueue) return false;
  const { pauseReason, items } = promptQueue.queue;

  return Boolean(pauseReason && items.length);
}

function isEmptyDraft(props: ComposerProps): boolean {
  return !props.queueEdit && !hasDraftContent(props);
}

// The primary button: Stop, Send, or, with nothing written, the voice button while no call runs and End while one does. Text in the draft is always Send.
export function sendButtonState(props: ComposerProps): SendState {
  return callSendState(props) ?? idleSendState(props);
}

const inCall: Partial<
  Record<ComposerConversation['kind'], 'connecting' | 'end'>
> = {
  connecting: 'connecting',
  connected: 'end',
};

// While a call runs here and the draft is empty, the button is End: it comes back as Send once the person types.
function callSendState(props: ComposerProps): 'connecting' | 'end' | undefined {
  if (conversationHasDraft(props.draft) || !props.conversation)
    return undefined;

  return inCall[props.conversation.kind];
}

function idleSendState(props: ComposerProps): SendState {
  const state = baseSendState(props);

  return state === 'blocked' && canStartConversation(props)
    ? 'conversation'
    : state;
}

/*
 * The pointer to a call in another Session: a small icon button exactly where the voice button would be, since a
 * second call cannot start. Everywhere else the Composer is a normal Session's.
 */
export function callPointer(
  props: ComposerProps,
): ComposerConversationElsewhere | undefined {
  return pointsElsewhere(props) ? elsewhereOf(props.conversation) : undefined;
}

// The voice button's place is free: nothing else takes the primary slot, and the Composer could start a call.
const pointsElsewhere = (props: ComposerProps): boolean =>
  sendButtonState(props) === 'blocked' && conversationSlotFree(props);

const elsewhereOf = (
  conversation: ComposerProps['conversation'],
): ComposerConversationElsewhere | undefined =>
  conversation?.kind === 'elsewhere' ? conversation : undefined;

function baseSendState(props: ComposerProps): SendState {
  const candidates = [
    ['stop', hasStopAction(props)],
    ['sending', props.sending],
    ['ready', isSendReady(props)],
  ] as const;

  return candidates.find(([, active]) => active)?.[0] ?? 'blocked';
}

// Where the voice button may stand: an idle, sendable Composer with nothing written and no Queued Prompt being edited.
const conversationSlotConditions: ((props: ComposerProps) => boolean)[] = [
  (props) => !isInactive(props),
  (props) => props.sendable ?? true,
  (props) => !props.queueEdit,
  (props) => !conversationHasDraft(props.draft),
];

const conversationSlotFree = (props: ComposerProps): boolean =>
  conversationSlotConditions.every((condition) => condition(props));

// The voice module offers the voice button only while no call runs anywhere: one Conversation runs per App.
const canStartConversation = (props: ComposerProps): boolean =>
  props.conversation?.kind === 'start' && conversationSlotFree(props);

function isConnectionSendable(props: ComposerProps): boolean {
  return (props.sendable ?? true) && allowsSubmission(props);
}

function isTurnRunning({
  configuration,
}: Pick<ComposerProps, 'configuration'>): boolean {
  return Boolean(configuration?.turnRunning);
}

// While a turn runs the one button is Stop, unless a written draft would queue behind it.
function hasStopAction(props: ComposerProps): boolean {
  return isTurnRunning(props) && Boolean(props.onStop) && !queuesDraft(props);
}

function queuesDraft(props: ComposerProps): boolean {
  return props.queueWhileRunning === true && !isIdleDraft(props);
}

function isIdleDraft(props: ComposerProps): boolean {
  return isEmptyDraft(props) && !sendResumesQueue(props);
}

type QueueingProps = Pick<
  ComposerProps,
  'configuration' | 'queueWhileRunning' | 'queueEdit' | 'draft'
>;

/*
 * What Send does to a written draft: Queue it behind the running turn, or send it now. Editing a Queued Prompt
 * saves it in place, and an empty draft resumes a paused queue, so both keep Send's name.
 */
export function sendsToQueue(props: QueueingProps): boolean {
  return queuesWhileRunning(props) && writtenNewDraft(props);
}

const queuesWhileRunning = (props: QueueingProps): boolean =>
  isTurnRunning(props) && props.queueWhileRunning === true;

const writtenNewDraft = (props: QueueingProps): boolean =>
  !props.queueEdit && hasDraftContent(props);

function allowsSubmission(props: ComposerProps): boolean {
  return !isTurnRunning(props) || props.queueWhileRunning === true;
}
