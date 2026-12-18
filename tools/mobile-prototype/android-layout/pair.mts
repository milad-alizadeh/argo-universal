// Pairs the Android phone with the test Server of the pair-local Run, by touch and typing through
// the app's own Add a Server screens, and approves it as the Server's owner. Run it once after
// each start of that Run, which makes a new Server: node android-layout/pair.mts
import { createRequire } from 'node:module';
import { AndroidPhone } from '../android.mts';
// @ts-expect-error The bridge's own module, in JavaScript.
import { isolatedRun } from '../local-device.mjs';
import { centre } from '../protocol.mts';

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
  first: Promise<{ deviceId: string; claimedName: string }>;
  stop(): void;
};
const { connectOwner, watchForDevice } = createRequire(import.meta.url)(
  '../.local/owner.cjs',
) as {
  connectOwner(address: string): Owner;
  watchForDevice(owner: Owner): Promise<Asking>;
};

const { port } = isolatedRun() as { port: number };
const address = `127.0.0.1:${port}`;
// Local Server Device only. The phone uses Noise.
const owner = connectOwner(`ws://${address}`);
const phone = await AndroidPhone.launch().catch((error: unknown) => {
  owner.close();
  throw error;
});
const tap = async (name: string): Promise<void> => {
  const at = centre(await phone.find(name, 30));
  await phone.touch(at, at, 0.06);
};
let asking: Asking | undefined;
try {
  const first = await phone.find('button.*', 60);
  if (
    first.id === 'button.composer' ||
    (await phone.controls()).some((control) => control.id === 'button.composer')
  ) {
    console.log('already paired');
  } else {
    asking = await watchForDevice(owner);
    const { invite } = await owner.client.pairing.mint.mutate();
    await tap('button.enter-code-instead');
    await phone.find('input.code', 30);
    await phone.type(invite.ticket);
    await tap('button.address');
    await phone.find('input.text', 30);
    await phone.type(address);
    await tap('button.ok');
    await tap('button.connect');
    const asked = await asking.first;
    await owner.client.pairing.allow.mutate({ deviceId: asked.deviceId });
    await phone.find('button.composer', 60);
    console.log(`paired as ${asked.claimedName}`);
  }
} finally {
  asking?.stop();
  owner.close();
  await phone.close();
}
