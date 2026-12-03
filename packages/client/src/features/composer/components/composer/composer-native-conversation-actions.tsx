import type { CardLayout } from './composer-card-types';

export interface NativeConversationActionsProps {
  layout: CardLayout;
  onCall: boolean;
  visible: boolean;
}

export const useNativeConversationActionsAvailable = (): boolean => false;

export function NativeConversationActions(
  _props: NativeConversationActionsProps,
): null {
  return null;
}
