import { fromCallback, type EventObject } from 'xstate';
import {
  conversationMachine,
  conversationSystemId,
  type ConversationActorRef,
} from '../conversation/conversation.machine';
import { findMachineActor } from '../lib/machine-actor';
import {
  openSessionsId,
  openSessionsMachine,
  type OpenSessionsActorRef,
  watchTurnActivity,
} from '../sessions';
import { caffeinate, type Caffeinate } from './caffeinate';

export type KeepAwakeInput = { caffeinate?: Caffeinate };

/*
 * The Mac stays awake while any Turn or live Conversation runs; an idle Agent session with no Conversation must not keep it awake.
 */
export const caffeinateActor = fromCallback<EventObject, KeepAwakeInput>(
  ({ input, self }) => {
    const sessions = findMachineActor(
      self.system,
      openSessionsId,
      openSessionsMachine,
    );

    if (!sessions) throw new Error('Keep awake requires open Sessions');

    const conversation = findMachineActor(
      self.system,
      conversationSystemId,
      conversationMachine,
    );

    return new IdleSleepAssertion(input.caffeinate ?? caffeinate).watch(
      sessions,
      conversation,
    );
  },
);

class IdleSleepAssertion {
  private stop: (() => void) | undefined;
  private turnsActive = false;
  private conversationActive = false;

  public constructor(private readonly acquire: Caffeinate) {}

  public watch(
    sessions: OpenSessionsActorRef,
    conversation?: ConversationActorRef,
  ): () => void {
    const unwatchTurns = watchTurnActivity(sessions, (active) => {
      this.turnsActive = active;
      this.sync();
    });

    const unwatchConversation = conversation
      ? this.watchConversation(conversation)
      : (): void => {};

    return (): void => {
      unwatchConversation();
      unwatchTurns();
      this.release();
    };
  }

  private watchConversation(conversation: ConversationActorRef): () => void {
    const update = (active: boolean): void => {
      if (this.conversationActive === active) return;
      this.conversationActive = active;
      this.sync();
    };

    update(conversation.getSnapshot().context.call !== null);

    const subscription = conversation.subscribe((snapshot) =>
      update(snapshot.context.call !== null),
    );

    return (): void => {
      subscription.unsubscribe();
      this.conversationActive = false;
    };
  }

  private sync(): void {
    if (this.turnsActive || this.conversationActive) this.hold();
    else this.release();
  }

  private hold(): void {
    this.stop ??= this.acquire(process.pid);
  }

  private release(): void {
    this.stop?.();
    this.stop = undefined;
  }
}
