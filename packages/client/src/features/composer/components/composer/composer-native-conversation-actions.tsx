import type { CardLayout } from './composer-card-types';

export interface NativeConversationActionsProps {
  layout: CardLayout;
  diameter: number;
  expanded: boolean;
}

export const useNativeConversationActionsAvailable = (): boolean => false;

export function NativeConversationActions(
  _props: NativeConversationActionsProps,
): null {
  return null;
}
