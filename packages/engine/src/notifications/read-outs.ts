import type { NotificationEvent } from '@repo/contracts';
import type { ConversationsPort } from '../conversation';
import { identityOfConnection } from '../rpc';
import type { RpcIdentity } from '../rpc/identity';
import { recentNotificationLimit } from './options';

export const notificationDevice = (identity: RpcIdentity): string =>
  identity.serverDevice ? 'server-device' : identity.deviceId;

const deviceFor = (connection: AbortSignal | undefined): string | undefined => {
  const identity = connection && identityOfConnection(connection);
  return identity && notificationDevice(identity);
};

type Completion = Extract<NotificationEvent, { kind: 'turn_ended' }>;

const readOutKey = (
  deviceId: string,
  { sessionId, turnId }: Pick<Completion, 'sessionId' | 'turnId'>,
): string => JSON.stringify([deviceId, sessionId, turnId]);

export class NotificationReadOuts {
  private readonly confirmed = new Set<string>();
  private readonly unlisten?: () => void;

  public constructor(
    private readonly conversation: ConversationsPort | undefined,
  ) {
    this.unlisten = conversation?.onConfirmedReadOut((event) => {
      const device = deviceFor(event.connection);
      if (!device) return;
      this.confirmed.add(readOutKey(device, event));
      if (this.confirmed.size > recentNotificationLimit) {
        const first = this.confirmed.values().next().value;
        if (first) this.confirmed.delete(first);
      }
    });
  }

  public heard(deviceId: string, event: Completion): boolean {
    return this.confirmed.has(readOutKey(deviceId, event));
  }

  public mayHear(deviceId: string, sessionId: string): boolean {
    return (
      deviceFor(this.conversation?.readOutConnection(sessionId)) === deviceId
    );
  }

  public close(): void {
    this.unlisten?.();
    this.confirmed.clear();
  }
}
