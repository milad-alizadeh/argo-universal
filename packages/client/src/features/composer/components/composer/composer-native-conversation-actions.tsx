import type { CardLayout } from './composer-card-types';

export interface NativeConversationActionsProps {
  layout: CardLayout;
}

export const useNativeConversationActionsAvailable = (): boolean => false;

export function NativeConversationActions(
  _props: NativeConversationActionsProps,
): null {
  return null;
}
