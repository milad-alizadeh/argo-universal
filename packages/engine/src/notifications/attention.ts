interface SessionAttention {
  deviceId: string;
  sessionId: string | null;
  expiresAt: number;
}

export class NotificationAttention {
  private readonly connections = new Map<string, SessionAttention>();

  public constructor(
    private readonly leaseMs: number,
    private readonly now: () => number,
  ) {}

  public report(
    connectionId: string,
    deviceId: string,
    sessionId: string | null,
  ): void {
    this.connections.set(connectionId, {
      deviceId,
      sessionId,
      expiresAt: this.now() + this.leaseMs,
    });
  }

  public forget(connectionId: string): void {
    this.connections.delete(connectionId);
  }

  public includes(deviceId: string, sessionId: string): boolean {
    for (const [id, attention] of this.connections) {
      const active = this.active(id, attention);

      if (attention.deviceId === deviceId && active === sessionId) return true;
    }

    return false;
  }

  private active(id: string, attention: SessionAttention): string | null {
    if (attention.expiresAt > this.now()) return attention.sessionId;
    this.connections.delete(id);

    return null;
  }
}
