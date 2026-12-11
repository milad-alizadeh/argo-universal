import {
  PcmSampleRate,
  type ConversationAvailability,
  type PcmSampleRate as PcmRate,
  type VoiceLanguage,
  type VoiceOption,
} from '@repo/contracts';
import type { ProviderVoices } from '../../conversation-settings';
import type {
  AccountVoices,
  ConversationProvider,
  ConversationStartRequest,
} from '../../provider';
import { GrokCall, type GrokCallOptions, type GrokSchedule } from './grok-call';
import { refreshGrokCli } from './grok-cli-refresh';
import { credentialOf, type GrokSignIn } from './grok-credential';
import { grokInstructions } from './grok-instructions';
import type { GrokPeer } from './grok-peer';
import {
  grokAppReason,
  grokConnectReason,
  grokRateReason,
  grokUnavailableReason,
} from './grok-reasons';
import { sessionUpdateOf, type GrokSessionUpdate } from './grok-session';
import { grokSignInFile, readOrRefreshGrokSignIn } from './grok-sign-in';
import {
  connectGrokSocket,
  type GrokSocket,
  type GrokSocketHandlers,
} from './grok-socket';
import {
  fetchGrokVoices,
  grokVoiceOf,
  grokVoicesOf,
  type GrokVoiceList,
} from './grok-voices';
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
  voices: ProviderVoices;
  readVoices?: GrokVoiceList;
  url?: string;
  limitMs?: number;
  schedule?: GrokSchedule;
  peer?: GrokPeer;
  connect?: GrokConnect;
};

const failureOf = (caught: Error): Error =>
  caught.message === grokUnavailableReason ||
  caught.message === grokConnectReason ||
  caught.message === grokRateReason ||
  caught.message === grokAppReason
    ? caught
    : new Error(grokConnectReason);

const rateOf = (sampleRate: number | undefined): PcmRate => {
  if (sampleRate === undefined) throw new Error(grokAppReason);

  const parsed = PcmSampleRate.safeParse(sampleRate);

  if (!parsed.success) throw new Error(grokRateReason);

  return parsed.data;
};

type OpenedSocket = {
  call: GrokCall;
  peer: GrokPeer;
  update: GrokSessionUpdate;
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
  private readonly readVoices: GrokVoiceList;
  private readonly url: string;
  private readonly limitMs: number | undefined;
  private readonly schedule: GrokSchedule | undefined;
  private readonly peer: GrokPeer | undefined;
  private readonly connect: GrokConnect;
  private refreshing: Promise<void> | undefined;

  public constructor(options: GrokProviderOptions) {
    this.environment = options.environment ?? blankEnvironment;
    this.readSignIn =
      options.readSignIn ??
      ((): ReturnType<GrokSignIn> =>
        readOrRefreshGrokSignIn(grokSignInFile(this.environment), () =>
          this.refreshSignIn(),
        ));
    this.kept = options.voices;
    this.readVoices = options.readVoices ?? fetchGrokVoices;
    this.url = options.url ?? realtimeUrl;
    this.limitMs = options.limitMs;
    this.schedule = options.schedule;
    this.peer = options.peer;
    this.connect = options.connect ?? connectGrokSocket;
  }

  public async availability(): Promise<ConversationAvailability> {
    const credential = await credentialOf(this.environment, this.readSignIn);

    return credential.present
      ? { usable: true }
      : { usable: false, reason: credential.reason };
  }

  public async voices(_locale: string): Promise<AccountVoices> {
    const stored = this.kept.read(this.id);
    const catalog = await this.catalog();

    return {
      voice: grokVoiceOf(stored?.voice, catalog),
      language: stored?.language ?? 'auto',
      voices: [...catalog],
    };
  }

  public async chooseVoice(voice: string): Promise<void> {
    const catalog = await this.catalog();

    if (!catalog.some((option) => option.id === voice)) {
      throw new Error(`There is no voice ${voice}`);
    }

    await this.kept.write(this.id, { voice });
  }

  public async chooseLanguage(language: VoiceLanguage): Promise<void> {
    await this.kept.write(this.id, { language });
  }

  public async start(request: ConversationStartRequest): Promise<GrokCall> {
    const token = await this.token();
    const peer = this.peer ?? createWeriftGrokPeer();

    return this.openedCall(peer, request, token);
  }

  private async token(): Promise<string> {
    const credential = await credentialOf(this.environment, this.readSignIn);

    if (!credential.present) throw new Error(credential.reason);

    return credential.token;
  }

  private refreshSignIn(): Promise<void> {
    if (!this.refreshing) {
      this.refreshing = refreshGrokCli(this.environment).finally(() => {
        this.refreshing = undefined;
      });
    }

    return this.refreshing;
  }

  private callFor(peer: GrokPeer, answer: string): GrokCall {
    const options: GrokCallOptions = { answer, peer };

    if (this.limitMs !== undefined) options.limitMs = this.limitMs;

    if (this.schedule !== undefined) options.schedule = this.schedule;

    return new GrokCall(options);
  }

  private catalog(): Promise<readonly VoiceOption[]> {
    return grokVoicesOf(this.environment.XAI_API_KEY, this.readVoices);
  }

  private async updateFor(
    request: ConversationStartRequest,
  ): Promise<GrokSessionUpdate> {
    const stored = this.kept.read(this.id);
    const catalog = await this.catalog();

    return sessionUpdateOf({
      instructions: grokInstructions(request),
      voice: grokVoiceOf(stored?.voice, catalog),
      language: stored?.language ?? 'auto',
      sampleRate: rateOf(request.sampleRate),
    });
  }

  // A failed voice list closes the peer before it answers, and the list's own reason is left as it is.
  private async sessionFor(
    peer: GrokPeer,
    request: ConversationStartRequest,
  ): Promise<GrokSessionUpdate> {
    try {
      return await this.updateFor(request);
    } catch (caught) {
      peer.close();
      throw caught;
    }
  }

  private async openedCall(
    peer: GrokPeer,
    request: ConversationStartRequest,
    token: string,
  ): Promise<GrokCall> {
    const update = await this.sessionFor(peer, request);
    const answer = await this.answered(peer, request.offer);
    const call = this.callFor(peer, answer);

    await this.connectCall({ call, peer, update, token });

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
      opened.call.opened(opened.update);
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
  options: GrokProviderOptions,
): GrokProvider => new GrokProvider(options);
