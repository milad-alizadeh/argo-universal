import type { ConversationStartRequest } from '../../provider';
import { callInstructions } from '../gpt-live/gpt-live-instructions';

const oneTool =
  "You have one function, ask_agent. Use it only for work in this session: code, files, tasks, continuing work, stopping, or the person's answer to the Agent. Answer greetings, who you are, and small talk yourself, as Argo. You have no web search, no X search and no other tools.";

const sayTheLine =
  "A system message that starts with 'Line to say:' is yours to speak. Say the words after it, in your own voice, and add nothing.";

const oneVoice =
  'You are the only voice the person hears. The lines about handing work to the Agent are private. Never say you are passing, handing, or sending work to an Agent, and never say that someone else is working. Call ask_agent without speaking.';

const fillerLine = (filler: boolean | undefined): string =>
  filler === false
    ? `Say nothing when you hand work over, until the line to say arrives. ${sayTheLine} ${oneVoice}`
    : `Say nothing about the handoff. ${sayTheLine} ${oneVoice}`;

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
