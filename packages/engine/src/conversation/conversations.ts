import { randomUUID } from 'node:crypto';
import type {
  ConversationAppEndInput,
  ConversationAvailability,
  ConversationDiagnostics,
  ConversationEndOutput,
  ConversationStartInput,
  ConversationStartOutput,
  ConversationStatus,
  ConversationUpdate,
} from '@repo/contracts';
import { waitFor } from 'xstate';
import { appOfConnection, type RpcConnection } from '../rpc';
import { Changes } from './changes';
import {
  answerOf,
  endedBetween,
  requireBegun,
  startSettled,
  type CallSnapshot,
} from './conversation-answer';
import { conductOf } from './conversation-conduct';
import { ConversationDevices } from './conversation-devices';
import { conversationRelayGate } from './conversation-isolate';
import { conversationOf } from './conversation-look';
import type { ConversationSettingsStore } from './conversation-settings';
import type { ConfirmedReadOut, ConversationEvent } from './conversation-types';
import type { ConversationActorRef } from './conversation.machine';
import type { ConversationsPort } from './conversations-port';
import type { ConversationSessions } from './session-link';
import { noProviderReason, noConversation, unavailable } from './unavailable';
import { VoiceChoices } from './voice-choices';

export type { ConversationsPort } from './conversations-port';

type CallStart = Extract<ConversationEvent, { type: 'call.start' }>;

// A quiet relay still runs the call. It only stops telling the App about words, which is what wakes the phone.
async function* relayedUpdates(
  changes: Changes,
  current: () => ConversationUpdate,
): AsyncGenerator<ConversationUpdate> {
  const gate = conversationRelayGate();
  const first = gate(current());

  if (first) yield first;

  while (await changes.next()) {
    const next = gate(current());

    if (next) yield next;
  }
}

const retainedDiagnosticOwners = 8;

/* The Conversation machine behind its Operations: the machine alone decides whether a start or an end may act. */
export class Conversations implements ConversationsPort {
  // Allow a brief backlog to arrive after the call ended, from the same App only.
  private readonly diagnosticOwners = new Map<string, string>();
  public readonly choices: VoiceChoices;
  public readonly devices = new ConversationDevices(
    () => this.snapshot().context.call?.connection ?? null,
  );

  public constructor(
    private readonly actor: ConversationActorRef,
    store: ConversationSettingsStore,
  ) {
    this.choices = new VoiceChoices(
      store,
      () => this.snapshot().context.providers,
    );
  }

  public async status(): Promise<ConversationStatus> {
    const update = this.current();

    return {
      ...update,
      // While a Conversation is active on the chosen provider, avoid re-probing provider auth on every reconnect or status refresh.
      availability:
        update.conversation === null
          ? await this.availability()
          : { usable: true },
    };
  }

  public onConfirmedReadOut(
    handler: (event: ConfirmedReadOut) => void,
  ): () => void {
    const subscription = this.actor.on('readOut.confirmed', handler);

    return (): void => subscription.unsubscribe();
  }

  public readOutConnection(
    sessionId: string,
    speakingTurnId?: string,
  ): AbortSignal | undefined {
    const { call, readOut } = this.snapshot().context;

    if (call?.sessionId !== sessionId) return undefined;

    const completion = readOut?.completion;

    if (
      speakingTurnId !== undefined &&
      (!call.speaking ||
        completion?.turnId !== speakingTurnId ||
        !completion.voiceId)
    )
      return undefined;

    return call.connection;
  }

  public diagnostics(
    { conversationId, events }: ConversationDiagnostics,
    connection: AbortSignal,
  ): void {
    const app = appOfConnection(connection);

    if (!app || this.diagnosticOwners.get(conversationId) !== app) return;
    const { log } = this.snapshot().context;

    for (const event of events)
      log(
        `Conversation ${conversationId}: App diagnostic ${JSON.stringify(event)}`,
      );
  }

  private current(): ConversationUpdate {
    const snapshot = this.snapshot();
    const { ended, partials } = snapshot.context;
    const { volume, microphoneGain } = this.choices.options();

    return {
      conversation: conversationOf(snapshot),
      ended,
      partials,
      enabled: this.choices.enabled(),
      provider: this.choices.provider()?.id ?? null,
      volume,
      microphoneGain,
    };
  }

  public async start(
    input: ConversationStartInput,
    connection?: AbortSignal,
  ): Promise<ConversationStartOutput> {
    this.requireStartable();
    const event = await this.callStart(input, connection);
    connection?.throwIfAborted();

    if (input.replaceConversationId) this.replaceLostPeer(input, connection);
    this.actor.send(event);
    requireBegun(this.snapshot(), event.conversationId);
    this.devices.used(connection);

    const answer = answerOf(
      await waitFor(this.actor, startSettled),
      event.conversationId,
    );

    this.rememberDiagnosticOwner(event.conversationId, connection);

    return answer;
  }

  private rememberDiagnosticOwner(
    conversationId: string,
    connection: AbortSignal | undefined,
  ): void {
    const app = connection && appOfConnection(connection);

    if (!app) return;

    this.diagnosticOwners.set(conversationId, app);

    if (this.diagnosticOwners.size <= retainedDiagnosticOwners) return;

    const oldest = this.diagnosticOwners.keys().next().value;

    if (oldest) this.diagnosticOwners.delete(oldest);
  }

  private replaceLostPeer(
    input: ConversationStartInput,
    connection: AbortSignal | undefined,
  ): void {
    const call = this.snapshot().context.call;
    const source = call?.connection;
    const app = source && appOfConnection(source);

    if (
      !call ||
      !source ||
      !connection ||
      call.conversationId !== input.replaceConversationId ||
      call.sessionId !== input.sessionId ||
      (connection !== source && (!app || appOfConnection(connection) !== app))
    )
      throw noConversation();

    this.ends({
      type: 'call.end',
      reason: 'app-disconnected',
      sessionId: call.sessionId,
    });
  }

  public end({
    sessionId,
    conversationId,
    failure,
  }: ConversationAppEndInput): ConversationEndOutput {
    const { call } = this.snapshot().context;

    if (conversationId && call?.conversationId !== conversationId)
      return { ended: false };

    if (failure === undefined)
      return {
        ended: this.ends({ type: 'call.end', reason: 'person', sessionId }),
      };

    if (!conversationId || !call || (sessionId && call.sessionId !== sessionId))
      return { ended: false };

    return { ended: this.ends({ type: 'call.failed', message: failure }) };
  }

  public hangUp(sessionId?: string): ConversationEndOutput {
    if (!this.ends({ type: 'call.end', reason: 'agent', sessionId }))
      throw noConversation();

    return { ended: true };
  }

  // Sends the end and answers whether the machine ended a call for it.
  private ends(
    end: Extract<ConversationEvent, { type: 'call.end' | 'call.failed' }>,
  ): boolean {
    const before = this.snapshot();
    this.actor.send(end);

    return endedBetween(before, this.snapshot());
  }

  // The machine's state now: the one place the call is read from.
  private snapshot(): CallSnapshot {
    return this.actor.getSnapshot();
  }

  public attach(sessions: ConversationSessions): void {
    this.actor.send({ type: 'sessions.attach', sessions });
  }

  public async *watch(
    signal: AbortSignal,
    connection?: Pick<RpcConnection, 'signal'>,
  ): AsyncGenerator<ConversationStatus> {
    for await (const update of this.updates(signal, connection)) {
      yield { ...update, availability: await this.availability() };
    }
  }

  public async *updates(
    signal: AbortSignal,
    connection?: Pick<RpcConnection, 'signal'>,
  ): AsyncGenerator<ConversationUpdate> {
    if (connection)
      this.actor.send({ type: 'call.appReconnect', signal: connection.signal });
    const changes = new Changes(this.actor, signal, this.choices);

    try {
      yield* relayedUpdates(changes, () => this.current());
    } finally {
      changes.stop();
    }
  }

  private async availability(): Promise<ConversationAvailability> {
    const provider = this.choices.provider();

    return provider
      ? provider.availability()
      : { usable: false, reason: noProviderReason };
  }

  private async callStart(
    input: ConversationStartInput,
    connection?: AbortSignal,
  ): Promise<CallStart> {
    const setup = this.choices.setup();
    const provider = this.choices.chosenProvider();

    return {
      type: 'call.start',
      conversationId: randomUUID(),
      sessionId: input.sessionId,
      offer: input.offer,
      ...(input.sampleRate !== undefined && { sampleRate: input.sampleRate }),
      ...(provider !== undefined && { provider }),
      setup,
      conduct: conductOf(this.choices.options()),
      connection,
    };
  }

  // Conversations are on and a provider is configured; the provider checks its own sign-in once when starting.
  private requireStartable(): void {
    if (!this.choices.enabled()) throw unavailable('Conversations are off');

    if (!this.choices.provider()) throw unavailable(noProviderReason);
  }
}
