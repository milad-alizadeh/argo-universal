import type { PromptRequest } from '@agentclientprotocol/sdk/unstable';
import type { ContentBlock, PromptSender } from '@repo/contracts';
import type { Subscription } from 'xstate';
import type { AcpSessionLease } from '../../../agents';
import type { AttachmentStorage } from '../../../blob';
import { promptMessageChange, type FeedActorRef } from '../../../feed';
import type { WriterActorRef, WriterCommit } from '../../../storage';
import { withConversationContext } from '../../conversation-prompt-context';
import {
  requireCommittedPromptDispatch,
  requireNativeCommandAuthority,
} from '../../prompt-authorization';
import { readAcpPromptContent } from './prompt-content';

export type LocalSubmission = {
  turnId: string;
  content: ContentBlock[];
  sender?: PromptSender;
  followUpSuggestions?: boolean;
  committed?: WriterCommit;
};

export type PromptCommitInput = {
  submission: LocalSubmission;
  lease: AcpSessionLease;
  feed: FeedActorRef;
  storage: AttachmentStorage;
  writer: WriterActorRef;
};

const requirePromptAdmission = (
  feed: FeedActorRef,
  signal: AbortSignal,
): void => {
  if (feed.getSnapshot().status !== 'active')
    throw new Error('Session Feed is unavailable');
  signal.throwIfAborted();
};

const rejectPromptStorage = (cause: unknown): never => {
  throw new Error('The prompt could not be saved; no Agent work was started', {
    cause,
  });
};

const stopWatchingCommitLifetime = (
  subscription: Subscription,
  signal: AbortSignal,
  abort: () => void,
): void => {
  subscription.unsubscribe();
  signal.removeEventListener('abort', abort);
};

const watchCommitLifetime = (
  feed: FeedActorRef,
  committed: PromiseWithResolvers<void>,
  signal: AbortSignal,
): (() => void) => {
  const abort = (): void =>
    committed.reject(new Error('Prompt admission ended before commit'));

  const subscription = feed.subscribe({
    complete: abort,
    error: committed.reject,
  });

  signal.addEventListener('abort', abort, { once: true });

  return () => stopWatchingCommitLifetime(subscription, signal, abort);
};

const enqueuePromptRow = (
  feed: FeedActorRef,
  submission: LocalSubmission,
  committed: WriterCommit,
): void => {
  feed.send({
    type: 'feed.change',
    turnId: submission.turnId,
    change: submissionChange(submission),
    committed,
  });
};

const submissionChange = (
  submission: LocalSubmission,
): ReturnType<typeof promptMessageChange> =>
  promptMessageChange(
    submission.turnId,
    submission.content,
    submission.sender ?? { type: 'user' },
  );

const enqueuePromptAndWaitForCommit = (
  input: PromptCommitInput,
  signal: AbortSignal,
): Promise<void> => {
  const committed = Promise.withResolvers<void>();
  const detach = watchCommitLifetime(input.feed, committed, signal);
  enqueuePromptRow(input.feed, input.submission, committed);

  return committed.promise.catch(rejectPromptStorage).finally(detach);
};

const readSupportedPromptBlocks = (
  input: PromptCommitInput,
): Promise<PromptRequest['prompt']> =>
  readAcpPromptContent({
    content: input.submission.content,
    capabilities:
      input.lease.initialization.agentCapabilities?.promptCapabilities ?? {},
    storage: input.storage,
  });

export const commitLocalPrompt = async (
  input: PromptCommitInput,
  signal: AbortSignal,
): Promise<PromptRequest> => {
  requireNativeCommandAuthority(
    input.submission.content,
    input.submission.sender,
  );
  const blocks = await readSupportedPromptBlocks(input);
  requirePromptAdmission(input.feed, signal);
  const { sessionId } = input.feed.getSnapshot().context;

  const prompt = withConversationContext(
    {
      database: input.storage.database,
      findFeed: () => input.feed,
      findWriter: () => input.writer,
    },
    { sessionId, sender: input.submission.sender, prompt: blocks },
  );

  await enqueuePromptAndWaitForCommit(input, signal);
  signal.throwIfAborted();
  requireCommittedPromptDispatch(
    {
      database: input.storage.database,
      sessionId,
    },
    input.submission.sender,
  );

  return {
    sessionId: input.lease.sessionId,
    prompt,
  };
};
