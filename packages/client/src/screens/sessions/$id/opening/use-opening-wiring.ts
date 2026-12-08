import { useAttachmentDraft } from '#features/composer';
import { useConnectionState } from '#features/connection';
import { useNewSessionConversation } from '#features/conversation';
import { useComposerScreenShare } from '#features/screen-sight';
import { useNavigate } from '#lib/product/navigation/navigation';
import { useUsageDetail } from '../use-usage-detail';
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
  const usageLimits = useUsageDetail(usageSubject(data));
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

  return {
    ...base,
    conversation: useOpeningConversation(sessionOpening, conversationRequested),
    screenShare: useComposerScreenShare(),
  };
}

// New Session's Usage limits are the chosen Agent's, so they follow a change of Agent.
const usageSubject = ({
  choices,
}: NewSessionData): { agent: string } | undefined =>
  choices.agent && { agent: choices.agent.id };

// The voice button, pressed for the person when New Session was opened to start a Conversation.
function useOpeningConversation(
  opening: ReturnType<typeof useSessionOpening>,
  requested: boolean,
): ReturnType<typeof useNewSessionConversation> {
  const { store, canOpen } = opening.session;
  const conversation = useNewSessionConversation((start) => store.call(start));

  useRequestedConversation(requested, conversation, canOpen);

  return conversation;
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
