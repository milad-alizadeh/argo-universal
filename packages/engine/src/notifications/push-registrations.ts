import type { Database } from '@repo/db';
import { device, devicePushRegistration } from '@repo/db/schema';
import { TRPCError } from '@trpc/server';
import { and, eq } from 'drizzle-orm';
import { watchPairedDeviceRemovals } from '../devices';
import {
  writeDatabaseJobAndWaitForCommit,
  type StorageTransaction,
  type WriterActorRef,
  type WriterJob,
} from '../storage';

interface RegistrationChange {
  deviceId: string;
  token: string | null;
  previousToken?: string;
  badgeEnabled?: boolean;
}

class WritePushRegistration implements WriterJob {
  public constructor(private readonly change: RegistrationChange) {}

  public describe(): string {
    return 'update a Device push registration';
  }

  public commit(transaction: StorageTransaction): void {
    try {
      this.write(transaction);
    } catch {
      // Drizzle error messages can include bound values. The Writer may log the failure.
      throw new Error('Could not store a Device push registration');
    }
  }

  private write(transaction: StorageTransaction): void {
    const { deviceId, token, previousToken } = this.change;
    const named = eq(devicePushRegistration.deviceId, deviceId);

    if (token === null) {
      const expected =
        previousToken === undefined
          ? named
          : and(named, eq(devicePushRegistration.token, previousToken));

      transaction.delete(devicePushRegistration).where(expected).run();

      return;
    }

    const paired = transaction
      .select({ platform: device.platform })
      .from(device)
      .where(eq(device.id, deviceId))
      .get();

    if (paired?.platform !== 'ios' && paired?.platform !== 'android') return;

    const badgeEnabled =
      paired.platform === 'ios' && this.change.badgeEnabled === true;

    transaction
      .insert(devicePushRegistration)
      .values({ deviceId, token, badgeEnabled })
      .onConflictDoUpdate({
        target: devicePushRegistration.deviceId,
        set: { token, badgeEnabled },
      })
      .run();
  }
}

type PushRegistration = Pick<
  typeof devicePushRegistration.$inferSelect,
  'token' | 'badgeEnabled'
>;

export class PushRegistrations {
  public constructor(
    private readonly database: Database,
    private readonly writer: WriterActorRef,
  ) {}

  public list(): string[] {
    return this.database
      .select({ id: devicePushRegistration.deviceId })
      .from(devicePushRegistration)
      .all()
      .map(({ id }) => id);
  }

  public registration(deviceId: string): PushRegistration | undefined {
    return this.database
      .select({
        token: devicePushRegistration.token,
        badgeEnabled: devicePushRegistration.badgeEnabled,
      })
      .from(devicePushRegistration)
      .where(eq(devicePushRegistration.deviceId, deviceId))
      .get();
  }

  public observeBadgeDevices(
    report: (devices: ReadonlyMap<string, string>) => void,
  ): () => void {
    const read = (): void => {
      const badges = this.database
        .select({
          id: devicePushRegistration.deviceId,
          token: devicePushRegistration.token,
        })
        .from(devicePushRegistration)
        .where(eq(devicePushRegistration.badgeEnabled, true))
        .all();

      report(new Map(badges.map(({ id, token }) => [id, token])));
    };

    const stopUnpair = watchPairedDeviceRemovals(this.writer, read);

    const commits = this.writer.on('writer.committed', ({ jobs }) => {
      if (jobs.some((job) => job instanceof WritePushRegistration)) read();
    });

    read();

    return (): void => {
      stopUnpair();
      commits.unsubscribe();
    };
  }

  public async set(
    deviceId: string,
    token: string | null,
    badgeEnabled: boolean,
  ): Promise<void> {
    const paired = this.database
      .select({ platform: device.platform })
      .from(device)
      .where(eq(device.id, deviceId))
      .get();

    if (paired?.platform !== 'ios' && paired?.platform !== 'android')
      throw new TRPCError({
        code: 'FORBIDDEN',
        message: 'Push registration requires a paired phone or tablet',
      });

    await this.write({ deviceId, token, badgeEnabled });
  }

  public invalidate(deviceId: string, previousToken: string): Promise<void> {
    return this.write({ deviceId, token: null, previousToken });
  }

  private write(change: RegistrationChange): Promise<void> {
    return writeDatabaseJobAndWaitForCommit(
      this.writer,
      new WritePushRegistration(change),
    );
  }
}
