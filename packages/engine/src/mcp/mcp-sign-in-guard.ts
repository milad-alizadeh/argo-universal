import { signInInProgressMessage } from './mcp-oauth-exchange';

/*
 * One browser sign-in of Argo's own at a time. Every sign-in on this computer comes back to the one loopback callback,
 * so a second Connect has no port of its own to bind: it is refused with what is actually in the way, rather than
 * colliding on the port, or being queued behind a browser tab the person may never finish (#2622).
 *
 * This serialises the Connects Argo runs. A Plugin's sign-in binds the same port and is not Core's to hold off, so a
 * Connect that races one still finds the port taken; `callbackBusyMessage` is what that says.
 */
export class McpSignInGuard {
  private waiting = false;
  public async whileSigningIn<T>(run: () => Promise<T>): Promise<T> {
    if (this.waiting) throw new Error(signInInProgressMessage);
    this.waiting = true;

    try {
      return await run();
    } finally {
      this.waiting = false;
    }
  }
}
