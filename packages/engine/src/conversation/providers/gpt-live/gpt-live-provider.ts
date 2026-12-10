import type { ConversationAvailability, VoiceLanguage } from '@repo/contracts';
import type { WebSocket } from 'ws';
import type {
  AccountVoices,
  ConversationProvider,
  ConversationStartRequest,
} from '../../provider';
import { codexAppServerAuth, type CodexAuth } from './codex-auth';
import { ChatGptAccount } from './gpt-live-account';
import { GptLiveCall } from './gpt-live-call';
import { callInstructions } from './gpt-live-instructions';
import {
  createCall,
  joinLink,
  TokenRejected,
  type CallOpening,
} from './gpt-live-requests';

export type GptLiveOptions = {
  auth?: CodexAuth;
  // Where a call is created, and where its control link joins (the call id is appended).
  callsUrl?: string;
  // Where the ChatGPT account keeps the voice and the language spoken.
  accountUrl?: string;
  linkUrl?: string;
  // How long a lost control link may stay down before the call ends.
  lostLinkMs?: number;
  // How often the control link is checked with a ping.
  pingMs?: number;
  missedPong?: () => void;
};

const lostLinkLimitMs = 15_000;

const pingEveryMs = 15_000;

/*
 * A single-use handoff from `availability()` to the immediately following `start()` or `voices()` call,
 * so starting a Conversation does not spawn `codex app-server` twice back-to-back. Never stored across calls.
 */
const handoffWindowMs = 5_000;

const settingsOf = (options: GptLiveOptions): Required<GptLiveOptions> => ({
  auth: codexAppServerAuth(),
  callsUrl: 'https://chatgpt.com/backend-api/codex/realtime/calls',
  accountUrl: 'https://chatgpt.com/backend-api',
  linkUrl: 'wss://api.openai.com/v1/live',
  lostLinkMs: lostLinkLimitMs,
  pingMs: pingEveryMs,
  missedPong: (): void => {},
  ...options,
});

/*
 * The GPT-Live Conversation provider: a call on the person's ChatGPT subscription, with the token asked from the installed Codex each time.
 * The token lives in memory for the call and is never stored or refreshed here; a rejected one is asked for again once per start.
 */
export class GptLiveProvider implements ConversationProvider {
  public readonly id = 'gpt-live';
  public readonly label = 'GPT-Live';
  public readonly experimental = true;
  private readonly settings: Required<GptLiveOptions>;
  private readonly account: ChatGptAccount;
  private handoff: { token: string; at: number } | undefined;

  public constructor(options: GptLiveOptions = {}) {
    this.settings = settingsOf(options);
    this.account = new ChatGptAccount(this.settings.accountUrl, () =>
      this.consumeToken(),
    );
  }

  public async availability(): Promise<ConversationAvailability> {
    const reading = await this.settings.auth.read();

    if (reading.signedIn) {
      this.handoff = { token: reading.token, at: Date.now() };

      return { usable: true };
    }

    this.handoff = undefined;

    return { usable: false, reason: reading.reason };
  }

  public voices(locale: string): Promise<AccountVoices> {
    return this.account.voices(locale);
  }

  public chooseVoice(voice: string): Promise<void> {
    return this.account.chooseVoice(voice);
  }

  public chooseLanguage(language: VoiceLanguage): Promise<void> {
    return this.account.chooseLanguage(language);
  }

  public start(request: ConversationStartRequest): Promise<GptLiveCall> {
    return this.open({
      offer: request.offer,
      instructions: callInstructions(request),
      briefing: request.briefing,
      filler: request.filler,
      opening: request.opening,
    });
  }

  private async open(opening: CallOpening): Promise<GptLiveCall> {
    const { callsUrl, linkUrl } = this.settings;
    const token = new StartToken(await this.consumeToken(), () => this.token());

    const created = await token.asking((fresh) =>
      createCall(callsUrl, fresh, opening),
    );

    const url = `${linkUrl}/${created.callId}`;

    // A refusal at the link joins the same call again; it never creates a second one.
    const link = await token.asking((fresh) => joinLink(url, fresh));

    return this.callOf({ answer: created.answer, url, link }, token.current);
  }

  private callOf(
    { answer, url, link }: { answer: string; url: string; link: WebSocket },
    token: string,
  ): GptLiveCall {
    return new GptLiveCall({
      answer,
      link,
      rejoin: () => joinLink(url, token),
      lostLinkMs: this.settings.lostLinkMs,
      pingMs: this.settings.pingMs,
      missedPong: this.settings.missedPong,
    });
  }

  private consumeToken(): Promise<string> {
    const pending = this.handoff;
    this.handoff = undefined;

    if (pending && Date.now() - pending.at <= handoffWindowMs)
      return Promise.resolve(pending.token);

    return this.token();
  }

  private async token(): Promise<string> {
    this.handoff = undefined;
    const reading = await this.settings.auth.read();

    if (!reading.signedIn) throw new Error(reading.reason);

    return reading.token;
  }
}

// The token one call start holds: when the service rejects it, Codex is asked for a fresh one once in the whole start.
class StartToken {
  private renewed = false;

  public constructor(
    private token: string,
    private readonly ask: () => Promise<string>,
  ) {}

  public get current(): string {
    return this.token;
  }

  public async asking<T>(attempt: (token: string) => Promise<T>): Promise<T> {
    try {
      return await attempt(this.token);
    } catch (error) {
      if (!(error instanceof TokenRejected)) throw error;

      return this.renewing(attempt, error);
    }
  }

  private async renewing<T>(
    attempt: (token: string) => Promise<T>,
    rejected: TokenRejected,
  ): Promise<T> {
    if (this.renewed) throw rejected;
    this.renewed = true;
    this.token = await this.ask();

    return attempt(this.token);
  }
}

export const createGptLiveProvider = (
  options: GptLiveOptions = {},
): GptLiveProvider => new GptLiveProvider(options);
