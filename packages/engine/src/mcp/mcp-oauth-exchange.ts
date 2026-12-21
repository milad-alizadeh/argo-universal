import { createHash, randomBytes } from 'node:crypto';
import {
  OAuthListener,
  openAuthorizeUrl,
  portTakenMessage,
  redirectUri,
} from '../plugins';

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

const consentDeclined = 'The sign-in was not completed in the browser.';

const consentTimedOut = 'The sign-in in the browser was not finished in time.';

/*
 * One browser sign-in Argo runs for itself, on the Server Device: it binds the same loopback callback a Plugin's
 * sign-in binds, opens the owner's browser and waits for the code to come back routed by `state`. Core has no Plugin to
 * be keyed by, so this is the Core caller that `oauth-listener.ts` always could serve but nothing reached (#2622).
 */
export class McpOAuthExchange {
  private readonly verifier = randomBytes(entropyBytes).toString('base64url');
  private readonly state = randomBytes(entropyBytes).toString('base64url');
  private readonly arrived = Promise.withResolvers<string | null>();
  private readonly listener: OAuthListener;
  public constructor(
    private readonly open: (url: string) => Promise<void> = openAuthorizeUrl,
    private readonly limitMs = exchangeLimitMs,
    private readonly log: (line: string) => void = noLog,
  ) {
    this.listener = new OAuthListener(
      (state) => this.callback(state),
      this.log,
    );
  }
  // Only the `state` this exchange issued is answered; any other is a callback the listener refuses as unknown.
  private callback(state: string): ((code: string | null) => void) | undefined {
    if (state !== this.state) return undefined;

    return (code: string | null): void => this.arrived.resolve(code);
  }
  // Binds the callback first, so the browser can never come back before Argo is listening for it.
  public async start(): Promise<StartedExchange> {
    if (!(await this.listener.listen())) throw new Error(portTakenMessage);

    return {
      state: this.state,
      codeChallenge: createHash('sha256')
        .update(this.verifier)
        .digest('base64url'),
      redirectUri,
    };
  }
  /*
   * Opens the browser and waits for the callback. A browser that could not be opened, a declined consent and a person
   * who never finished each end the sign-in rather than leaving the port bound.
   */
  public async finish(url: string): Promise<FinishedExchange> {
    let expired = false;

    const timer = setTimeout(() => {
      expired = true;
      this.arrived.resolve(null);
    }, this.limitMs);

    try {
      this.open(url).catch(() => this.arrived.resolve(null));
      const code = await this.arrived.promise;

      if (code === null)
        throw new Error(expired ? consentTimedOut : consentDeclined);

      return { code, verifier: this.verifier };
    } finally {
      clearTimeout(timer);
    }
  }
  public close(): Promise<void> {
    this.listener.close();

    return this.listener.closed();
  }
}
