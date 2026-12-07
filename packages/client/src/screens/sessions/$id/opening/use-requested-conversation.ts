import { router, useIsFocused } from 'expo-router';
import { useEffect, useRef } from 'react';
import type { ComposerConversation } from '#features/composer';
import { startConversationParam } from '../../../../lib/product/navigation/new-session';
import { requestedConversation } from './requested-conversation';

const clearedParam = { [startConversationParam.name]: undefined };

/*
 * New Session opened by the App Shortcut presses its own voice button once it can, so the Session opens and its
 * Conversation starts as if the person had pressed it. The request is taken off the URL once handled, so the next
 * link asks again, and is handled at most once per request.
 */
export function useRequestedConversation(
  requested: boolean,
  slot: ComposerConversation | undefined,
  ready: boolean,
): void {
  const focused = useIsFocused();
  const handled = useRef(false);

  useEffect(() => {
    if (!requested) {
      handled.current = false;

      return;
    }

    const step = requestedConversation({
      requested: !handled.current,
      focused,
      ready,
      slot,
    });

    if (step === 'none' || step === 'wait') return;
    handled.current = true;

    // Only the focused page may change the URL's params; a page left behind just forgets the request.
    if (focused) router.setParams(clearedParam);
    if (step === 'press' && slot?.kind === 'start') slot.onStart();
  }, [requested, focused, ready, slot]);
}
