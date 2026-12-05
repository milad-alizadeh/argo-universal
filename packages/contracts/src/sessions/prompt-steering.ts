import type { ContentBlock } from '../feed/content-block';
import type { PromptSender } from '../feed/prompt-sender';

type Prompt = { prompt: readonly ContentBlock[]; sender?: PromptSender };

// The first line of a Prompt that is a native command, `/name` or `$name`.
export function nativeLine(
  content: readonly ContentBlock[],
): string | undefined {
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

// The Agent runs a command its Prompt begins with, as the person's Composer sends it.
const beginsWithNativeCommand = ([first]: readonly ContentBlock[]): boolean =>
  first?.type === 'text' &&
  nativeLine([first]) === first.text.split(/\r?\n/u)[0];

// An Agent's native command runs as a Prompt of its own, as typed; steered into a running Turn it would be plain text.
export const startsOwnTurn = ({ prompt, sender }: Prompt): boolean =>
  sender !== undefined &&
  sender.type !== 'user' &&
  beginsWithNativeCommand(prompt);

// The delegated results a Prompt carries, which the Server delivers only while their follow-through is open.
export const delegatedResultOf = (
  sender: PromptSender | undefined,
): string[] | undefined =>
  sender?.type === 'session' ? sender.delegatedResult : undefined;

// Skill invocations, delegated results and an Agent's native commands must run in their own Turn, never steered into a running one.
export const mustStartOwnTurn = (prompt: Prompt): boolean =>
  prompt.sender?.type === 'skill' ||
  delegatedResultOf(prompt.sender) !== undefined ||
  startsOwnTurn(prompt);
