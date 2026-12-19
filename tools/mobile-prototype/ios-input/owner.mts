import { createRequire } from 'node:module';
import { basename } from 'node:path';
// @ts-expect-error Local JavaScript bridge.
import { isolatedRun } from '../local-device.mjs';

// The owner runs in the local test bundle. Keep its engine-only types out of the tools project.
type Owner = {
  client: {
    pairing: {
      mint: { mutate(): Promise<{ invite: { ticket: string } }> };
      allow: { mutate(input: { deviceId: string }): Promise<unknown> };
    };
  };
  close(): void;
};
type Asking = {
  first: Promise<{
    deviceId: string;
    claimedName: string;
    claimedPlatform: string;
  }>;
  stop(): void;
};

export async function registration() {
  if (process.env.PROBE_APPEARANCE_RUN !== '1')
    throw Error('Use a disposable pair-appearance Run');
  const { connectOwner, watchForDevice } = createRequire(import.meta.url)(
    '../.local/owner.cjs',
  ) as {
    connectOwner: (url: string) => Owner;
    watchForDevice: (owner: Owner) => Promise<Asking>;
  };
  const { home, port } = isolatedRun() as { home: string; port: number };
  if (
    !basename(home).startsWith('server.appearance.') ||
    !Number.isInteger(port)
  )
    throw Error('Unexpected fixture');
  const owner = connectOwner('ws://127.0.0.1:' + port);
  let asking: Asking | undefined;
  const close = () => {
    asking?.stop();
    owner.close();
  };
  try {
    asking = await watchForDevice(owner);
    const first = asking.first;
    let early = false;
    void first.then(
      () => {
        early = true;
      },
      () => {
        early = true;
      },
    );
    const { invite } = await owner.client.pairing.mint.mutate();
    if (!/^\d{6}$/.test(invite.ticket)) throw Error('Expected numeric ticket');
    return {
      port,
      ticket: invite.ticket,
      close,
      registered: () => early,
      arm() {
        if (early) throw Error('Unexpected pending registration');
      },
      async approve() {
        let timer: NodeJS.Timeout | undefined;
        try {
          const request = await Promise.race([
            first,
            new Promise<never>((_, reject) => {
              timer = setTimeout(() => reject(Error('No registration')), 8000);
            }),
          ]);
          if (
            request.claimedName !== 'iPhone' ||
            request.claimedPlatform !== 'ios' ||
            isolatedRun().home !== home
          )
            throw Error('Unexpected test device');
          await owner.client.pairing.allow.mutate({
            deviceId: request.deviceId,
          });
        } finally {
          clearTimeout(timer);
        }
      },
    };
  } catch (error) {
    close();
    throw error;
  }
}
