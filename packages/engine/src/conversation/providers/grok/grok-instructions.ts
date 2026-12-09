import type { ConversationStartRequest } from '../../provider';
import { callInstructions } from '../gpt-live/gpt-live-instructions';

const oneTool =
  "You have one function, ask_agent. Hand the person's request for work to it, in their words. You have no web search, no X search and no other tools.";

const fillerLine = (filler: boolean | undefined): string =>
  filler === false
    ? 'Say nothing when you hand work over, until the Agent replies.'
    : 'When you hand work over, say one short line, then wait.';

// Argo's instructions, then the person's, then this call. The briefing comes last.
export function grokInstructions(request: ConversationStartRequest): string {
  return [
    callInstructions(request),
    ...(request.opening ? [request.opening] : []),
    oneTool,
    fillerLine(request.filler),
    request.briefing,
  ].join('\n');
}
