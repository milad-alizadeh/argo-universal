export interface ConversationLiveActivityProps {
  active: boolean;
  conversationId: string | undefined;
  end: () => void;
}

export const ConversationLiveActivity = (
  _props: ConversationLiveActivityProps,
): null => null;
