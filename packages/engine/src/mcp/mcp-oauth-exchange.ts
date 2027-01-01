import { createHash, randomBytes } from 'node:crypto';
import {
  OAuthListener,
  openAuthorizeUrl,
  redirectUri,
  type OAuthCallback,
} from '../plugins';
import { reasonOf } from './mcp-reason';

export { redirectUri } from '../plugins';

const entropyBytes = 32;

const noLog = (): void => {};

// The person has five minutes in the browser, as a Plugin's own exchange does; after that the sign-in is given up.
const exchangeLimitMs = 300_000;

export type StartedExchange = {
  state: string;
  codeChallenge: string;
  redirectUri: string;
};

export type FinishedExchange = { code: string; verifier: string };

/*
 * How a sign-in ended when it ended without a code. Each is a different thing to tell the owner, and telling them apart
 * is the difference between trying again and changing something: the person said no, the person never came back, the
 * Connect itself was given up, or the sign-in never started at all and its cause says why (#2622).
 */
type Ending =
  | { kind: 'declined' }
  | { kind: 'timedOut' }
  | { kind: 'abandoned' }
  | { kind: 'misdirected' }
  | { kind: 'unstarted'; cause: unknown };

type Arrival = { kind: 'code'; code: string } | Ending;

const consentDeclined = 'The sign-in was declined in the browser.';

const consentTimedOut = 'The sign-in in the browser was not finished in time.';

export const consentAbandoned =
  'The sign-in was given up before it was finished in the browser.';

const consentMisdirected =
  'The browser came back from another sign-in server than the one it was sent to, so the sign-in was refused.';

const consentUnstarted = (reason: string): string =>
  `The sign-in in the browser could not be started: ${reason}`;

const endingMessage = (ending: Ending): string => {
  switch (ending.kind) {
    case 'declined':
      return consentDeclined;
    case 'timedOut':
      return consentTimedOut;
    case 'abandoned':
      return consentAbandoned;
    case 'misdirected':
      return consentMisdirected;
    default:
      return consentUnstarted(reasonOf(ending.cause));
  }
};

const callbackPort = new URL(redirectUri).port;

/*
 * The one loopback callback is one port for the whole computer, and a Plugin's sign-in binds the same one, so a Connect
 * that cannot bind it is told what is actually in the way rather than asked to free a port Argo may be holding itself.
 */
const callbackBusyMessage = `Another sign-in is already waiting in the browser, or port ${callbackPort} is in use by something else. Finish or cancel that sign-in, then try again.`;

// Two Connects cannot share the one callback, so the second is refused outright rather than queued behind a browser tab.
export const signInInProgressMessage =
  'A sign-in is already waiting in the browser. Finish or cancel it, then connect again.';

export type ExchangeOptions = {
  // How the owner's browser is opened; the real opener when a test does not play it (#2622).
  open?: (url: string) => Promise<void>;
  limitMs?: number;
  log?: (line: string) => void;
  /*
   * The Connection waiting on the Connect. A person who closes the App, or the Connect's own screen, gives the sign-in
   * up: the callback is let go at once rather than held for the rest of the five minutes, where it would turn the next
   * Connect, and any Plugin sign-in, away (#2622).
   */
  cancelled?: AbortSignal;
  // The authorization server the browser is sent to, and whether it always says so on the way back (RFC 9207).
  issuer?: { name: string; always: boolean };
};

/*
 * One browser sign-in Argo runs for itself, on the Server Device: it binds the same loopback callback a Plugin's
 * sign-in binds, opens the owner's browser and waits for the code to come back routed by `state`. Core has no Plugin to
 * be keyed by, so this is the Core caller that `oauth-listener.ts` always could serve but nothing reached (#2622).
 */
export class McpOAuthExchange {
  private readonly verifier = randomBytes(entropyBytes).toString('base64url');
  private readonly state = randomBytes(entropyBytes).toString('base64url');
  private readonly arrived = Promise.withResolvers<Arrival>();
  private readonly listener: OAuthListener;
  private readonly open: (url: string) => Promise<void>;
  private readonly limitMs: number;
  private readonly cancelled: AbortSignal | undefined;
  private readonly issuer: ExchangeOptions['issuer'];
  private readonly abandon = (): void =>
    this.arrived.resolve({ kind: 'abandoned' });
  public constructor({
    open = openAuthorizeUrl,
    limitMs = exchangeLimitMs,
    log = noLog,
    cancelled,
    issuer,
  }: ExchangeOptions = {}) {
    this.issuer = issuer;
    this.open = open;
    this.limitMs = limitMs;
    this.cancelled = cancelled;
    this.listener = new OAuthListener((state) => this.callback(state), log);
    cancelled?.addEventListener('abort', this.abandon, { once: true });

    // One given up before the browser was ever due has no abort left to hear.
    if (cancelled?.aborted) this.abandon();
  }
  // Only the `state` this exchange issued is answered; any other is a callback the listener refuses as unknown.
  private callback(state: string): OAuthCallback | undefined {
    if (state !== this.state) return undefined;

    return (code, issuer): void =>
      this.arrived.resolve(this.arrivalOf(code, issuer));
  }
  // A code another authorization server sent is never spent at this one, which is how one server steals another's code.
  private arrivalOf(code: string | null, issuer: string | null): Arrival {
    if (issuer === null ? this.issuer?.always : issuer !== this.issuer?.name)
      return { kind: 'misdirected' };

    return code === null ? { kind: 'declined' } : { kind: 'code', code };
  }
  // Binds the callback first, so the browser can never come back before Argo is listening for it.
  public async start(): Promise<StartedExchange> {
    if (!(await this.listener.listen())) throw new Error(callbackBusyMessage);

    return {
      state: this.state,
      codeChallenge: createHash('sha256')
        .update(this.verifier)
        .digest('base64url'),
      redirectUri,
    };
  }
  /*
   * Opens the browser and waits for the callback. A sign-in that never started, a declined consent, a person who never
   * finished and a Connect that was given up each end the sign-in, each saying which it was, rather than leaving the
   * port bound.
   */
  public async finish(url: string): Promise<FinishedExchange> {
    const timer = setTimeout(
      () => this.arrived.resolve({ kind: 'timedOut' }),
      this.limitMs,
    );

    try {
      if (!this.cancelled?.aborted)
        this.open(url).catch((cause: unknown) =>
          this.arrived.resolve({ kind: 'unstarted', cause }),
        );
      const arrival = await this.arrived.promise;

      if (arrival.kind === 'code')
        return { code: arrival.code, verifier: this.verifier };

      throw new Error(
        endingMessage(arrival),
        arrival.kind === 'unstarted' ? { cause: arrival.cause } : {},
      );
    } finally {
      clearTimeout(timer);
    }
  }
  public close(): Promise<void> {
    this.cancelled?.removeEventListener('abort', this.abandon);
    this.listener.close();

    return this.listener.closed();
  }
}
