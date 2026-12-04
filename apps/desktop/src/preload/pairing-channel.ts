/// <reference lib="dom" />

import type { DesktopBridge } from '@repo/contracts';
import { ipcRenderer } from 'electron';
import { z } from 'zod';

type Pairing = NonNullable<DesktopBridge['pairing']>;

type Events = Parameters<Pairing['connect']>[1];

const Message = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('open') }),
  z.object({ kind: z.literal('data'), data: z.instanceof(ArrayBuffer) }),
  z.object({ kind: z.literal('closed'), message: z.string().optional() }),
]);

function receive(port: MessagePort, events: Events): void {
  port.onmessage = ({ data }): void => {
    const message = Message.safeParse(data);

    if (!message.success) {
      events.close('The desktop channel sent an invalid message');
      port.close();

      return;
    }

    switch (message.data.kind) {
      case 'open':
        events.open();
        break;
      case 'data':
        events.data(new Uint8Array(message.data.data));
        break;
      case 'closed':
        events.close(message.data.message);
        port.close();
        break;
    }
  };
}

function devicePlatform(): Pairing['platform'] {
  switch (process.platform) {
    case 'darwin':
      return 'macos';
    case 'win32':
      return 'windows';
    default:
      return 'linux';
  }
}

export const pairingChannel: Pairing = {
  platform: devicePlatform(),
  deviceKey: () => ipcRenderer.invoke('pairing:device-key'),
  connect(address, events) {
    const { port1, port2 } = new MessageChannel();

    receive(port1, events);
    ipcRenderer.postMessage('pairing:channel', address, [port2]);

    return {
      write: (bytes) => port1.postMessage(bytes),
      close: () => port1.close(),
    };
  },
};
