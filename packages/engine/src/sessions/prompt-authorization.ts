import type { ContentBlock, PromptSender } from '@repo/contracts';
import type { CoreHooks } from '@repo/contracts/plugins';
import type { Database } from '@repo/db';
import { TRPCError } from '@trpc/server';
import { allowsDelegation } from './orchestration/result-store';

type SubmitHook = CoreHooks['prompt.submit'];

type Prompt = { prompt: readonly ContentBlock[]; sender?: PromptSender };

type Destination = { sessionId: string; database: Database };

function nativeLine(content: readonly ContentBlock[]): string | undefined {
  return content.flatMap((block) =>
    block.type === 'text'
      ? block.text
          .split(/\r?\n/u)
          .filter((line) =>
            /^\s*(?:\/\s*[\w$.:-]+|\$[a-z][\w-]*)(?:\s|$)/u.test(line),
          )
      : [],
  )[0];
}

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

// The Agent runs a command its Prompt begins with, as the person's Composer sends it.
const beginsWithNativeCommand = ([first]: readonly ContentBlock[]): boolean =>
  first?.type === 'text' &&
  nativeLine([first]) === first.text.split(/\r?\n/u)[0];

// An Agent's native command runs as a Prompt of its own, as typed; steered into a running Turn it would be plain text.
export const startsOwnTurn = ({ prompt, sender }: Prompt): boolean =>
  sender !== undefined &&
  sender.type !== 'user' &&
  beginsWithNativeCommand(prompt);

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

// Skill invocations, delegated results and an Agent's native commands must run in their own Turn.
export function requireQueueSteeringAuthority(prompt: Prompt): void {
  if (
    prompt.sender?.type === 'skill' ||
    delegatedResultOf(prompt.sender) ||
    startsOwnTurn(prompt)
  )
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
