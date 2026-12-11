import type { Conversation, ConversationStatus } from '@repo/contracts';
import { listenerSet } from '@repo/kit/listener-set';
import { useSyncExternalStore } from 'react';

export interface ConversationPlacement {
  serverId: string;
  sessionId: string;
  signal: AbortSignal;
}

/*
 * The call the person has just asked for, before the Server has it. Opening the microphone, making the offer and the
 * Server's start take a moment, and the Conversation's status and glow shows from the press, so the App holds the Session it is placing
 * the call in until the Server's own call takes over or the start fails. One Conversation runs per App, so one is held.
 */
class PlacedConversation {
  private placement: {
    call: ConversationPlacement;
    controller: AbortController;
  } | null = null;
  private readonly listeners = listenerSet();

  public read = (): ConversationPlacement | null =>
    this.placement?.call ?? null;

  public subscribe = this.listeners.subscribe;

  public place(serverId: string, sessionId: string): ConversationPlacement {
    this.placement?.controller.abort();
    const controller = new AbortController();

    const call = { serverId, sessionId, signal: controller.signal };
    this.placement = { call, controller };
    this.listeners.notify();

    return call;
  }

  public holds(serverId: string, sessionId: string): boolean {
    return (
      this.placement?.call.serverId === serverId &&
      this.placement.call.sessionId === sessionId
    );
  }

  public release(serverId: string, sessionId: string): void {
    if (!this.holds(serverId, sessionId)) return;
    this.placement?.controller.abort();
    this.clear();
  }

  // A later placement in the same Session keeps its own place.
  public finish(placement: ConversationPlacement): void {
    if (this.placement?.call === placement) this.clear();
  }

  private clear(): void {
    this.placement = null;
    this.listeners.notify();
  }
}

export const placedConversation = new PlacedConversation();

export const placingConversationId = 'placing';

// The Session a call is being placed in, as the App holds it.
export const usePlacedConversation = (): ConversationPlacement | null =>
  useSyncExternalStore(
    placedConversation.subscribe,
    placedConversation.read,
    placedConversation.read,
  );

export function usePlacedSession(serverId: string): string | null {
  const placement = usePlacedConversation();

  return placement?.serverId === serverId ? placement.sessionId : null;
}

// What a placed call looks like until the Server has it: connecting, with no elapsed time yet.
const placingIn = (sessionId: string): Conversation => ({
  conversationId: placingConversationId,
  sessionId,
  status: 'connecting',
  state: 'none',
  trouble: null,
  startedAt: null,
});

// The Server's call when it has one; otherwise the call being placed, so the status, glow and End show from the press.
export const withPlacedConversation = (
  status: ConversationStatus,
  placed: string | null,
): ConversationStatus =>
  status.conversation || placed === null
    ? status
    : { ...status, conversation: placingIn(placed) };
