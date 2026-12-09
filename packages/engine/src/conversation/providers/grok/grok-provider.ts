import type { ConversationAvailability, VoiceLanguage } from '@repo/contracts';
import type { ProviderVoices } from '../../conversation-settings';
import type {
  AccountVoices,
  ConversationProvider,
  ConversationStartRequest,
} from '../../provider';
import { GrokCall, type GrokCallOptions, type GrokSchedule } from './grok-call';
import { credentialOf, type GrokSignIn } from './grok-credential';
import { grokInstructions } from './grok-instructions';
import type { GrokPeer } from './grok-peer';
import { grokConnectReason, grokUnavailableReason } from './grok-reasons';
import { sessionUpdateOf, type GrokSessionUpdate } from './grok-session';
import { readGrokSignIn, grokSignInFile } from './grok-sign-in';
import {
  connectGrokSocket,
  type GrokSocket,
  type GrokSocketHandlers,
} from './grok-socket';
import { grokVoiceOf, grokVoices, knownGrokVoice } from './grok-voices';
import { createWeriftGrokPeer } from './grok-werift-peer';

const realtimeUrl = 'wss://api.x.ai/v1/realtime?model=grok-voice-latest';

// A provider built with no process environment has no key. NODE_ENV is the one field ProcessEnv requires.
const blankEnvironment: NodeJS.ProcessEnv = { NODE_ENV: 'test' };

export type GrokConnect = (
  handlers: GrokSocketHandlers,
) => Promise<{ send(data: string | Buffer): void; close(): void }>;

export type GrokProviderOptions = {
  environment?: NodeJS.ProcessEnv;
  readSignIn?: GrokSignIn;
  voices?: ProviderVoices;
  url?: string;
  limitMs?: number;
  schedule?: GrokSchedule;
  peer?: GrokPeer;
  connect?: GrokConnect;
};

class MemoryVoices implements ProviderVoices {
  private readonly kept = new Map<
    string,
    { voice: string | null; language: VoiceLanguage }
  >();

  public read(
    providerId: string,
  ): { voice: string | null; language: VoiceLanguage } | undefined {
    return this.kept.get(providerId);
  }

  public async write(
    providerId: string,
    choice: { voice?: string | null; language?: VoiceLanguage },
  ): Promise<void> {
    const current = this.kept.get(providerId) ?? {
      voice: null,
      language: 'auto' as const,
    };

    this.kept.set(providerId, { ...current, ...choice });
  }
}

const failureOf = (caught: Error): Error =>
  caught.message === grokUnavailableReason ||
  caught.message === grokConnectReason
    ? caught
    : new Error(grokConnectReason);

type OpenedSocket = {
  call: GrokCall;
  peer: GrokPeer;
  request: ConversationStartRequest;
  token: string;
};

/*
 * Grok voice. GPT-Live stays the default. A key in XAI_API_KEY is used when it is non-empty.
 * Otherwise the Grok Build sign-in is read, and only then. The credential is a local of start.
 */
export class GrokProvider implements ConversationProvider {
  public readonly id = 'grok';
  public readonly label = 'Grok voice';
  public readonly experimental = true;
  private readonly environment: NodeJS.ProcessEnv;
  private readonly readSignIn: GrokSignIn;
  private readonly kept: ProviderVoices;
  private readonly url: string;
  private readonly limitMs: number | undefined;
  private readonly schedule: GrokSchedule | undefined;
  private readonly peer: GrokPeer | undefined;
  private readonly connect: GrokConnect;

  public constructor(options: GrokProviderOptions = {}) {
    this.environment = options.environment ?? blankEnvironment;
    this.readSignIn =
      options.readSignIn ??
      ((): ReturnType<GrokSignIn> =>
        readGrokSignIn(grokSignInFile(this.environment)));
    this.kept = options.voices ?? new MemoryVoices();
    this.url = options.url ?? realtimeUrl;
    this.limitMs = options.limitMs;
    this.schedule = options.schedule;
    this.peer = options.peer;
    this.connect = options.connect ?? connectGrokSocket;
  }

  public async availability(): Promise<ConversationAvailability> {
    const credential = credentialOf(this.environment, this.readSignIn);

    return credential.present
      ? { usable: true }
      : { usable: false, reason: credential.reason };
  }

  public async voices(_locale: string): Promise<AccountVoices> {
    const stored = this.kept.read(this.id);

    return {
      voice: grokVoiceOf(stored?.voice),
      language: stored?.language ?? 'auto',
      voices: [...grokVoices],
    };
  }

  public async chooseVoice(voice: string): Promise<void> {
    if (!knownGrokVoice(voice)) throw new Error(`There is no voice ${voice}`);

    await this.kept.write(this.id, { voice });
  }

  public async chooseLanguage(language: VoiceLanguage): Promise<void> {
    await this.kept.write(this.id, { language });
  }

  public async start(request: ConversationStartRequest): Promise<GrokCall> {
    const token = this.token();
    const peer = this.peer ?? createWeriftGrokPeer();

    return this.openedCall(peer, request, token);
  }

  private token(): string {
    const credential = credentialOf(this.environment, this.readSignIn);

    if (!credential.present) throw new Error(credential.reason);

    return credential.token;
  }

  private callFor(peer: GrokPeer, answer: string): GrokCall {
    const options: GrokCallOptions = { answer, peer };

    if (this.limitMs !== undefined) options.limitMs = this.limitMs;

    if (this.schedule !== undefined) options.schedule = this.schedule;

    return new GrokCall(options);
  }

  private updateFor(request: ConversationStartRequest): GrokSessionUpdate {
    const stored = this.kept.read(this.id);

    return sessionUpdateOf({
      instructions: grokInstructions(request),
      voice: grokVoiceOf(stored?.voice),
      language: stored?.language ?? 'auto',
    });
  }

  private async openedCall(
    peer: GrokPeer,
    request: ConversationStartRequest,
    token: string,
  ): Promise<GrokCall> {
    const answer = await this.answered(peer, request.offer);
    const call = this.callFor(peer, answer);

    await this.connectCall({ call, peer, request, token });

    return call;
  }

  private async connectCall(opened: OpenedSocket): Promise<void> {
    let socket: GrokSocket | undefined;

    try {
      socket = await this.connect({
        url: this.url,
        token: opened.token,
        onText: (text) => opened.call.text(text),
        onBinary: (packet) => opened.call.binary(packet),
        onClose: () => opened.call.lost(),
      });
      opened.call.use(socket);
      opened.call.opened(this.updateFor(opened.request));
    } catch (caught) {
      socket?.close();
      opened.peer.close();
      throw caught instanceof Error
        ? failureOf(caught)
        : new Error(grokConnectReason);
    }
  }

  private async answered(peer: GrokPeer, offer: string): Promise<string> {
    try {
      return await peer.answer(offer);
    } catch (caught) {
      peer.close();
      throw caught instanceof Error
        ? failureOf(caught)
        : new Error(grokConnectReason);
    }
  }
}

export const createGrokProvider = (
  options: GrokProviderOptions = {},
): GrokProvider => new GrokProvider(options);
