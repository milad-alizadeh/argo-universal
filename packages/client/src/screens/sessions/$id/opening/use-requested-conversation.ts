import { startConversationParam } from '@repo/contracts/session-route';
import { router, useIsFocused } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import type { ComposerConversation } from '#features/composer';
import {
  requestedConversation,
  requestedConversationWaitMs,
} from './requested-conversation';

const clearedParam = { [startConversationParam.name]: undefined };

// True once a request has waited `requestedConversationWaitMs`; a new request starts the wait over.
function useExpired(requested: boolean): boolean {
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    if (!requested) return;

    const timer = setTimeout(
      () => setExpired(true),
      requestedConversationWaitMs,
    );

    return (): void => {
      clearTimeout(timer);
      setExpired(false);
    };
  }, [requested]);

  return expired;
}

/*
 * New Session opened by the App Shortcut presses its own voice button once it can, so the Session opens and its
 * Conversation starts as if the person had pressed it. The request is taken off the URL once handled, so the next
 * link asks again, and each request is handled at most once.
 */
export function useRequestedConversation(
  requested: boolean,
  slot: ComposerConversation | undefined,
  ready: boolean,
): void {
  const focused = useIsFocused();
  const expired = useExpired(requested);
  const handled = useRef(false);

  useEffect(() => {
    if (!requested) {
      handled.current = false;

      return;
    }

    const step = requestedConversation({
      requested: !handled.current,
      focused,
      expired,
      ready,
      slot,
    });

    if (step === 'none' || step === 'wait') return;
    handled.current = true;

    // Only the focused page may change the URL's params; a page left behind just forgets the request.
    if (focused) router.setParams(clearedParam);

    if (step === 'press' && slot?.kind === 'start') slot.onStart();
  }, [requested, focused, expired, ready, slot]);
}
