import {
  mustStartOwnTurn,
  nativeLine,
  type ContentBlock,
  type PromptSender,
} from '@repo/contracts';
import type { CoreHooks } from '@repo/contracts/plugins';
import type { Database } from '@repo/db';
import { TRPCError } from '@trpc/server';
import { allowsDelegation } from './orchestration/result-store';

type SubmitHook = CoreHooks['prompt.submit'];

type Prompt = { prompt: readonly ContentBlock[]; sender?: PromptSender };

type Destination = { sessionId: string; database: Database };

/*
 * Who may send a native command, `/name` or `$name`: the person, and an Agent writing its own Prompt to a Session it
 * starts or prompts, which runs it as the person would type it (proposed in ADR-0012, 2026-12-03). A Prompt that carries text from
 * elsewhere (a delegated result or input, a Plugin, a Schedule or the Conversation's spoken request) never does.
 */
const sendsNativeCommands = (sender: PromptSender | undefined): boolean =>
  !sender ||
  sender.type === 'user' ||
  sender.type === 'skill' ||
  sender.type === 'remote-agent' ||
  (sender.type === 'session' &&
    !sender.delegatedResult &&
    !sender.delegatedInput);

export function requireNativeCommandAuthority(
  content: readonly ContentBlock[],
  sender: PromptSender | undefined,
): void {
  if (sendsNativeCommands(sender)) return;

  if (nativeLine(content) !== undefined)
    throw new Error(
      'A native command runs only from a person’s Prompt or an Agent’s own Prompt to a Session.',
    );
}

// Runs the shared Hook without letting a rewrite grant native command authority.
export async function runPromptSubmitHook(
  hook: SubmitHook,
  input: Parameters<SubmitHook>[0],
): ReturnType<SubmitHook> {
  const answer = await hook(input);

  if (!('drop' in answer))
    requireUnchangedNativeCommand(input.prompt, answer.prompt);

  return answer;
}

function requireUnchangedNativeCommand(
  original: readonly ContentBlock[],
  rewritten: readonly ContentBlock[],
): void {
  if (nativeLine(rewritten) === undefined) return;

  if (JSON.stringify(original) !== JSON.stringify(rewritten))
    throw new Error(
      'A Hook changed a native command. Submit the exact command in the App.',
    );
}

const delegatedResultOf = (
  sender: PromptSender | undefined,
): string[] | undefined =>
  sender?.type === 'session' ? sender.delegatedResult : undefined;

// Queue preparation silently discards a revoked result after validating its content.
export function allowsPromptDelivery(
  { sessionId, database }: Destination,
  sender: PromptSender | undefined,
): boolean {
  const ids =
    sender?.type === 'session' && sender.delegatedInput
      ? [sender.delegatedInput]
      : delegatedResultOf(sender);

  return !ids || allowsDelegation(database, sessionId, ids);
}

export function requireQueueSteeringAuthority(prompt: Prompt): void {
  if (mustStartOwnTurn(prompt))
    throw new TRPCError({
      code: 'CONFLICT',
      message: 'This Prompt must start its own Turn.',
    });
}

// The Feed commit can yield to a workflow close. Check again before ACP dispatch.
export function requireCommittedPromptDispatch(
  destination: Destination,
  sender: PromptSender | undefined,
): void {
  if (!allowsPromptDelivery(destination, sender))
    throw new Error('Delegated follow-through closed before dispatch.');
}
