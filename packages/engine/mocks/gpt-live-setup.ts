import type {
  ConversationProviderCall,
  ConversationProviderEvent,
  ConversationStartRequest,
} from '../src/conversation/provider';
import type { CodexReading } from '../src/conversation/providers/gpt-live/codex-auth';
import type { GptLiveCall } from '../src/conversation/providers/gpt-live/gpt-live-call';
import { createGptLiveProvider } from '../src/conversation/providers/gpt-live/gpt-live-provider';
import {
  startFakeEndpoint,
  type FakeGptLiveEndpoint,
} from './gpt-live-endpoint';
import { ScriptedAuth } from './scripted-auth';

export const signedIn = (token: string): CodexReading => ({
  signedIn: true,
  token,
});

export const request = {
  offer: 'v=0 offer',
  briefing: 'Session: Fix the build',
};

type FixtureOptions = {
  // Tokens the control link accepts when they differ from the ones that create a call.
  linkAccepts?: string[];
  // How long a lost control link may stay down; generous unless a test is about the loss.
  lostLinkMs?: number;
  // How often the call checks its control link with a ping; the provider's own unless a test is about it.
  pingMs?: number;
};

const generousGraceMs = 30_000;

export type GptLiveFixture = {
  endpoint: FakeGptLiveEndpoint;
  auth: ScriptedAuth;
  provider: ReturnType<typeof createGptLiveProvider>;
  // Starts a call, waits until its control link joins, and ends it when the fixture closes.
  start: (request: ConversationStartRequest) => Promise<GptLiveCall>;
  // Ends every call it started, then the fake service, and waits until both are gone.
  close: () => Promise<void>;
};

type Timing = Pick<FixtureOptions, 'lostLinkMs' | 'pingMs'>;

const providerFor = (
  endpoint: FakeGptLiveEndpoint,
  auth: ScriptedAuth,
  timing: Timing,
): GptLiveFixture['provider'] =>
  createGptLiveProvider({
    auth,
    callsUrl: `${endpoint.httpBase}/backend-api/codex/realtime/calls`,
    accountUrl: `${endpoint.httpBase}/backend-api`,
    linkUrl: `${endpoint.linkBase}/v1/live`,
    ...timing,
  });

class Fixture implements GptLiveFixture {
  private readonly calls: GptLiveCall[] = [];

  public constructor(
    public readonly endpoint: FakeGptLiveEndpoint,
    public readonly auth: ScriptedAuth,
    public readonly provider: GptLiveFixture['provider'],
  ) {}

  public readonly start = async (
    started: ConversationStartRequest,
  ): Promise<GptLiveCall> => {
    const call = await this.provider.start(started);
    this.calls.push(call);
    await this.endpoint.joined;

    return call;
  };

  public readonly close = async (): Promise<void> => {
    for (const call of this.calls) call.end();
    await this.endpoint.close();
  };
}

// A provider wired to a local fake of the service that accepts `accepts`, and to a Codex that answers `readings`.
export async function fixtureOf(
  readings: CodexReading[],
  accepts: string[],
  options: FixtureOptions = {},
): Promise<GptLiveFixture> {
  const { linkAccepts, ...timing } = options;
  const endpoint = await startFakeEndpoint({ accepts, linkAccepts });
  const auth = new ScriptedAuth(readings);

  return new Fixture(
    endpoint,
    auth,
    providerFor(endpoint, auth, { lostLinkMs: generousGraceMs, ...timing }),
  );
}

// Everything the call reports from now on.
export function heard(
  call: ConversationProviderCall,
): ConversationProviderEvent[] {
  const events: ConversationProviderEvent[] = [];
  call.listen((event) => events.push(event));

  return events;
}

// A fixture that accepts the token `t1`, with a call already started on it.
export async function startedCall(
  options: FixtureOptions = {},
): Promise<GptLiveFixture & { call: GptLiveCall }> {
  const fixture = await fixtureOf([signedIn('t1')], ['t1'], options);

  return { ...fixture, call: await fixture.start(request) };
}
