import { useUsageLimits } from '#features/agents';
import { useAttachmentDraft } from '#features/composer';
import { useConnectionState } from '#features/connection';
import { useNewSessionConversation } from '#features/conversation';
import { toNewSessionInput } from '#features/sessions';
import { useNavigate } from '#lib/product/navigation/navigation';
import type { NewSessionWiring } from './new-session-wiring';
import { type NewSessionData, useNewSessionData } from './use-new-session-data';
import { useRequestedConversation } from './use-requested-conversation';
import { type AttachmentDraft, useSessionOpening } from './use-session-opening';
import { useStartServers } from './use-start-servers';

export function useOpeningWiring(
  projectId: string | undefined,
  draft: string | undefined,
  conversationRequested: boolean,
): Omit<NewSessionWiring, 'callout'> {
  const navigate = useNavigate();
  const connected = useConnectionState() === 'open';
  const data = useNewSessionData(projectId);
  const attachmentDraft = useNewSessionDraft(data, draft);
  const sessionOpening = useSessionOpening(attachmentDraft, data, connected);
  const usageLimits = useUsageLimits(usageSubject(data));
  const servers = useStartServers();

  const base = {
    servers,
    data,
    usageLimits,
    connected,
    navigate,
    attachmentDraft,
    sessionOpening,
  };

  const conversation = useOpeningConversation(sessionOpening);
  const ready = connected && toNewSessionInput(data.choices) !== undefined;
  useRequestedConversation(conversationRequested, conversation, ready);

  return { ...base, conversation };
}

// New Session's Usage limits are the chosen Agent's, so they follow a change of Agent.
const usageSubject = ({
  choices,
}: NewSessionData): { agent: string } | undefined =>
  choices.agent && { agent: choices.agent.id };

function useOpeningConversation(
  opening: ReturnType<typeof useSessionOpening>,
): ReturnType<typeof useNewSessionConversation> {
  const { store } = opening.session;

  return useNewSessionConversation((start) => store.call(start));
}

function useNewSessionDraft(
  data: NewSessionData,
  draft: string | undefined,
): AttachmentDraft {
  const project = data.choices.project;

  return useAttachmentDraft(
    project && { type: 'new-session', projectId: project.id },
    draft,
  );
}
