import type { ConversationStartRequest } from '../../provider';
import { callInstructions } from '../gpt-live/gpt-live-instructions';

const oneTool =
  "You have one function, ask_agent. Use it only for work in this session: code, files, tasks, continuing work, stopping, or the person's answer to the Agent. Answer greetings, who you are, and small talk yourself, as Argo. You have no web search, no X search and no other tools.";

// The tags that mark Argo's updates to the model. grok-call.ts writes them.
export const updateTag = 'Agent update:';

export const backgroundTag = 'Background:';

const summarizeUpdate = `A message that starts with '${updateTag}' comes from Argo, not the person. Briefly summarize it aloud in your own voice in one or two short, natural sentences, without calling ask_agent. Never read long text, lists, code, file paths, or markdown word for word; give the key takeaway for a listener. If it is a short question or permission request, ask it clearly and concisely. A message that starts with '${backgroundTag}' is silent context from Argo; remember it and do not reply to it.`;

const oneVoice =
  'You are the only voice the person hears. The lines about handing work to the Agent are private. Never say you are passing, handing, or sending work to an Agent, and never say that someone else is working.';

const fillerLine = (filler: boolean | undefined): string =>
  filler === false
    ? `Say nothing when you hand work over, until an update arrives. Call ask_agent without speaking. ${summarizeUpdate} ${oneVoice}`
    : `When you call ask_agent, briefly acknowledge the person's request in one short sentence, without mentioning any handoff. ${summarizeUpdate} ${oneVoice}`;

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
