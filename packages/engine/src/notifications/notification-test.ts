import { randomUUID } from 'node:crypto';
import type { DesktopAlertResult, NotificationTest } from '@repo/contracts';
import type {
  NotificationTestDevice,
  NotificationTestResult,
} from '@repo/contracts/operations/notifications';
import type { Database } from '@repo/db';
import { device } from '@repo/db/schema';
import type { ExpoPush, PushProbe } from './expo-push';
import { describeRefusal } from './expo-refusal';
import type { PushRegistrations } from './push-registrations';
import { schedulePush } from './push-timer';
import { serverDeviceId } from './read-outs';

// How long a desktop App has to say whether the system showed the alert.
const defaultAnswerMs = 8000;

// What every test says, on every Device: a title and when it was sent.
const testMessage = (
  sentAt: number,
): Pick<NotificationTest, 'title' | 'body'> => ({
  title: 'Argo test notification',
  body: `Sent at ${new Date(sentAt).toISOString()}`,
});

/** One App Connection that can carry a test alert. */
export interface TestDestination {
  deviceId: string;
  deliver: boolean;
  test: (test: NotificationTest) => void;
}

interface NotificationTestsInput {
  database: Database;
  serverId: string;
  registrations: Pick<PushRegistrations, 'registration'>;
  outbox: Pick<ExpoPush, 'probe'>;
  destinations: () => Iterable<TestDestination>;
  log: (line: string) => void;
  now: () => number;
  answerMs?: number;
}

interface PairedDevice {
  deviceId: string;
  name: string;
  platform: string;
}

type Answer = DesktopAlertResult;

type Outcome = Pick<NotificationTestDevice, 'via' | 'outcome' | 'detail'>;

const phones = new Set(['ios', 'android']);

/**
 * Sends a test notification to every paired Device by the path its real notifications take, and reports what
 * each path answered: Expo's ticket and receipt for a phone, the system's own answer for a desktop App.
 */
export class NotificationTests {
  private readonly waiting = new Map<string, (answer: Answer) => void>();

  public constructor(private readonly input: NotificationTestsInput) {}

  public async run(): Promise<NotificationTestResult> {
    const sentAt = this.input.now();

    const devices = await Promise.all(
      this.paired().map(async (paired) => ({
        ...paired,
        ...(await this.test(paired, sentAt)),
      })),
    );

    for (const result of devices)
      this.input.log(
        `Test notification to ${result.name} (${result.platform}, ${result.deviceId}) via ${result.via}: ${result.outcome}, ${result.detail}`,
      );

    return { sentAt, devices };
  }

  /** The App's answer to a test alert; false when `id` is no test waiting. */
  public answer(id: string, failure: string | undefined): boolean {
    const settle = this.waiting.get(id);

    if (!settle) return false;
    settle(
      failure === undefined
        ? { shown: true }
        : { shown: false, reason: failure },
    );

    return true;
  }

  private paired(): PairedDevice[] {
    return this.input.database
      .select({
        id: device.id,
        name: device.name,
        platform: device.platform,
        serverDevice: device.serverDevice,
      })
      .from(device)
      .all()
      .map(({ id, name, platform, serverDevice }) => ({
        deviceId: serverDevice ? serverDeviceId : id,
        name,
        platform,
      }));
  }

  private test(paired: PairedDevice, sentAt: number): Promise<Outcome> {
    const connected = [...this.input.destinations()].filter(
      (destination) => destination.deviceId === paired.deviceId,
    );

    const delivering = connected.filter((destination) => destination.deliver);

    if (delivering.length > 0) return this.desktop(delivering, sentAt);

    const registration = this.input.registrations.registration(paired.deviceId);

    if (registration) return this.phone(registration.token, sentAt);

    return Promise.resolve(unreachable(paired, connected.length > 0));
  }

  private async phone(token: string, sentAt: number): Promise<Outcome> {
    const probe = await this.input.outbox.probe({
      to: token,
      ...testMessage(sentAt),
      sound: 'default',
    });

    return { via: 'expo', ...probeOutcome(probe) };
  }

  private async desktop(
    destinations: readonly TestDestination[],
    sentAt: number,
  ): Promise<Outcome> {
    const id = `test:${randomUUID()}`;
    const answer = this.wait(id);

    for (const destination of destinations)
      destination.test({
        id,
        serverId: this.input.serverId,
        ...testMessage(sentAt),
        occurredAt: sentAt,
      });

    const answered = await answer;

    if (!answered)
      return {
        via: 'app',
        outcome: 'not_shown',
        detail: 'The App did not say the system showed it',
      };

    return answered.shown
      ? { via: 'app', outcome: 'delivered', detail: 'The system showed it' }
      : { via: 'app', outcome: 'refused', detail: answered.reason };
  }

  private wait(id: string): Promise<Answer | undefined> {
    return new Promise((resolve) => {
      const cancel = schedulePush(
        () => settle(undefined),
        this.input.answerMs ?? defaultAnswerMs,
      );

      const settle = (answer: Answer | undefined): void => {
        cancel();
        this.waiting.delete(id);
        resolve(answer);
      };

      this.waiting.set(id, settle);
    });
  }
}

function unreachable(paired: PairedDevice, connected: boolean): Outcome {
  if (connected)
    return {
      via: 'none',
      outcome: 'notifications_off',
      detail: 'The App is connected with notifications off in its Settings',
    };

  if (phones.has(paired.platform))
    return {
      via: 'none',
      outcome: 'no_push_token',
      detail:
        'The phone has sent this Server no push token: turn on notifications in its Settings',
    };

  return {
    via: 'none',
    outcome: 'not_shown',
    detail:
      'The App is not connected, and a desktop App shows notifications only while it runs',
  };
}

function probeOutcome(probe: PushProbe): Omit<Outcome, 'via'> {
  if (probe.kind !== 'accepted')
    return { outcome: 'refused', detail: describeRefusal(probe) };

  const ticket = `Expo ticket ${probe.ticketId}`;
  const { receipt } = probe;

  if (receipt.kind === 'handed-off')
    return {
      outcome: 'delivered',
      detail: `${ticket}; receipt ok: Apple or Google took it`,
    };

  if (receipt.kind === 'pending')
    return { outcome: 'accepted', detail: `${ticket}; no receipt yet` };

  return {
    outcome: 'refused',
    detail: `${ticket}; receipt: ${describeRefusal(receipt)}`,
  };
}
