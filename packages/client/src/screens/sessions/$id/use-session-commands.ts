import type { ContentBlock } from '@repo/contracts';
import { useMutation } from '@tanstack/react-query';
import {
  type ComposerDraft,
  useAttachmentDraft,
  useFollowUpDismissal,
} from '#features/composer';
import { type ServerMutation, type TRPC, useTRPC } from '#features/connection';
import {
  type SessionConfigChange,
  useSessionConfigChange,
} from '#features/sessions';
import { useFollowUpSuggestionsPreference } from '#features/settings';
import { useContextCommand } from './use-context-command';
import { useCreatePullRequest } from './use-create-pull-request';
import { useQueueCommand, type QueueCommandSender } from './use-prompt-queue';
import { useRetryPrompt } from './use-retry-prompt';

type SessionMutation<Name extends 'submit' | 'cancel'> = ServerMutation<
  TRPC['session'][Name]
>;

type AttachmentDraft = ReturnType<typeof useAttachmentDraft>;

export type SessionCommands = Omit<
  AttachmentDraft,
  'clearDraft' | 'uploadDraftAsPrompt'
> & {
  followUpSuggestions?: boolean;
  dismissedFollowUpTurnId?: string;
  dismissFollowUp?: (turnId: string) => void;
  promptSession: SessionMutation<'submit'>;
  createPullRequest: ReturnType<typeof useCreatePullRequest>;
  cancelTurn: SessionMutation<'cancel'>;
  setConfigOption: SessionConfigChange['setConfigOption'];
  changeConfig: SessionConfigChange['change'];
  queueCommand: QueueCommandSender;
  contextCommand: (name: 'compact' | 'clear') => void;
  sendDraft: (sent: ComposerDraft, steer?: boolean) => Promise<void>;
  // Sends a stopped Turn's prompt again, once, and leaves the draft as it is.
  retryPrompt: (prompt: ContentBlock[], turnId: string) => void;
  retriedTurnId?: string;
};

interface SessionCommandTarget {
  sessionId: string;
  resumeAfterCommand: () => void;
  agent: string | undefined;
}

type DraftCommands = Omit<
  SessionCommands,
  | 'cancelTurn'
  | 'setConfigOption'
  | 'changeConfig'
  | 'queueCommand'
  | 'createPullRequest'
  | 'contextCommand'
>;

interface PromptFollowUp {
  clearDraft: () => void;
  resumeAfterCommand: () => void;
}

// Draft uploads and successful commands resume a Feed that has closed.
export function useSessionCommands(
  target: SessionCommandTarget,
): SessionCommands {
  return {
    ...useDraftCommands(target),
    createPullRequest: useCreatePullRequest(
      target.sessionId,
      target.resumeAfterCommand,
    ),
    queueCommand: useQueueCommand(target),
    contextCommand: useContextCommand(target),
    cancelTurn: useCancelTurn(target.resumeAfterCommand),
    ...useConfigCommands(target),
  };
}

function useConfigCommands({
  sessionId,
  resumeAfterCommand,
}: SessionCommandTarget): Pick<
  SessionCommands,
  'setConfigOption' | 'changeConfig'
> {
  const { setConfigOption, change } = useSessionConfigChange(
    sessionId,
    resumeAfterCommand,
  );

  return { setConfigOption, changeConfig: change };
}

function useDraftCommands(target: SessionCommandTarget): DraftCommands {
  const followUp = useFollowUpCommands(target.sessionId);
  const draft = usePromptDraft(target, followUp.followUpSuggestions === true);

  const retry = useRetryPrompt(target.sessionId, target.resumeAfterCommand);

  return { ...draft, ...followUp, ...retry };
}

function useFollowUpCommands(
  sessionId: string,
): Pick<
  SessionCommands,
  'followUpSuggestions' | 'dismissedFollowUpTurnId' | 'dismissFollowUp'
> {
  const dismissal = useFollowUpDismissal(sessionId);
  const { enabled: followUpSuggestions } = useFollowUpSuggestionsPreference();

  return {
    followUpSuggestions,
    dismissedFollowUpTurnId: dismissal.turnId,
    dismissFollowUp: dismissal.dismiss,
  };
}

function usePromptDraft(
  target: SessionCommandTarget,
  followUpSuggestions: boolean,
): Omit<DraftCommands, 'retryPrompt' | 'retriedTurnId'> {
  const { clearDraft, uploadDraftAsPrompt, ...draft } = useAttachmentDraft({
    type: 'session',
    sessionId: target.sessionId,
  });

  const promptSession = usePromptSession({ ...target, clearDraft });

  const sendDraft = draftSender(
    { sessionId: target.sessionId, promptSession, followUpSuggestions },
    uploadDraftAsPrompt,
  );

  return { ...draft, promptSession, sendDraft };
}

function usePromptSession({
  clearDraft,
  resumeAfterCommand,
}: PromptFollowUp): SessionMutation<'submit'> {
  const trpc = useTRPC();

  const onSuccess = (): void => {
    clearDraft();
    resumeAfterCommand();
  };

  return useMutation(trpc.session.submit.mutationOptions({ onSuccess }));
}

function useCancelTurn(onSuccess: () => void): SessionMutation<'cancel'> {
  const trpc = useTRPC();

  return useMutation(trpc.session.cancel.mutationOptions({ onSuccess }));
}

type DraftSendTarget = {
  sessionId: string;
  promptSession: SessionMutation<'submit'>;
  followUpSuggestions: boolean;
};

function draftSender(
  { sessionId, promptSession, followUpSuggestions }: DraftSendTarget,
  uploadDraftAsPrompt: AttachmentDraft['uploadDraftAsPrompt'],
): (sent: ComposerDraft, steer?: boolean) => Promise<void> {
  return async (sent, steer) => {
    promptSession.reset();
    const prompt = await uploadDraftAsPrompt(sent);

    if (prompt?.length)
      promptSession.mutate({ sessionId, prompt, followUpSuggestions, steer });
  };
}
