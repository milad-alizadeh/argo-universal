export interface ConversationLiveActivityProps {
  active: boolean;
  conversationId: string | undefined;
  microphoneMuted: boolean;
  end: () => void;
  toggleMicrophone: () => void;
}

export const ConversationLiveActivity = (
  _props: ConversationLiveActivityProps,
): null => null;
