import type { Conversation, ConversationStatus } from '@repo/contracts';
import { listenerSet } from '@repo/kit/listener-set';
import { useSyncExternalStore } from 'react';

export interface ConversationPlacement {
  sessionId: string;
  signal: AbortSignal;
}

/*
 * The call the person has just asked for, before the Server has it. Opening the microphone, making the offer and the
 * Server's start take a moment, and the Conversation's status and glow shows from the press, so the App holds the Session it is placing
 * the call in until the Server's own call takes over or the start fails. One Conversation runs per App, so one is held.
 */
class PlacedConversation {
  private placement: { sessionId: string; controller: AbortController } | null =
    null;
  private readonly listeners = listenerSet();

  public read = (): string | null => this.placement?.sessionId ?? null;

  public subscribe = this.listeners.subscribe;

  public place(sessionId: string): ConversationPlacement {
    this.placement?.controller.abort();
    const controller = new AbortController();

    this.placement = { sessionId, controller };
    this.listeners.notify();

    return { sessionId, signal: controller.signal };
  }

  public holds(sessionId: string): boolean {
    return this.read() === sessionId;
  }

  public release(sessionId: string): void {
    if (!this.holds(sessionId)) return;
    this.placement?.controller.abort();
    this.clear();
  }

  // A later placement in the same Session keeps its own place.
  public finish(placement: ConversationPlacement): void {
    if (this.placement?.controller.signal === placement.signal) this.clear();
  }

  private clear(): void {
    this.placement = null;
    this.listeners.notify();
  }
}

export const placedConversation = new PlacedConversation();

export const placingConversationId = 'placing';

// The Session a call is being placed in, as the App holds it.
export const usePlacedConversation = (): string | null =>
  useSyncExternalStore(
    placedConversation.subscribe,
    placedConversation.read,
    placedConversation.read,
  );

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
