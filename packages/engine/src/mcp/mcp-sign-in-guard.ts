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
  private waiting: { serverId: string; controller: AbortController } | null =
    null;
  // Which server's sign-in is waiting, so a Settings page opened meanwhile offers to cancel it.
  public signingInTo(serverId: string): boolean {
    return this.waiting?.serverId === serverId;
  }
  // The person gives the sign-in up, which lets the callback go at once rather than after the time consent has.
  public cancel(serverId: string): void {
    if (this.signingInTo(serverId)) this.waiting?.controller.abort();
  }
  // The Server is stopping: a sign-in a paired Device started has no Connection of its own to end it.
  public close(): void {
    this.waiting?.controller.abort();
  }
  public async whileSigningIn<T>(
    serverId: string,
    run: (cancelled: AbortSignal) => Promise<T>,
  ): Promise<T> {
    if (this.waiting) throw new Error(signInInProgressMessage);
    const controller = new AbortController();
    this.waiting = { serverId, controller };

    try {
      return await run(controller.signal);
    } finally {
      this.waiting = null;
    }
  }
}
