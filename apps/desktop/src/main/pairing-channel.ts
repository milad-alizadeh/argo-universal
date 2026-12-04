import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { channelConnectTimeoutMs, channelUrl } from '@repo/contracts';
import { app, ipcMain, safeStorage, type MessagePortMain } from 'electron';
import { z } from 'zod';
import { isTrustedWindow } from './trusted-window';

const highestPort = 65_535;

const keyBytes = 32;

const Address = z.object({
  host: z.string().regex(/^(?:[a-z\d_.-]+|[a-f\d:.]+)$/i),
  port: z.number().int().min(1).max(highestPort),
});

function deviceKey(): string {
  if (
    !safeStorage.isEncryptionAvailable() ||
    (process.platform === 'linux' &&
      safeStorage.getSelectedStorageBackend() === 'basic_text')
  )
    throw new Error('Secure storage is unavailable on this computer');

  const file = path.join(app.getPath('userData'), 'device-key');

  if (existsSync(file)) return safeStorage.decryptString(readFileSync(file));

  const key = randomBytes(keyBytes).toString('hex');

  writeFileSync(file, safeStorage.encryptString(key), {
    flag: 'wx',
    mode: 0o600,
  });

  return key;
}

// Electron opens only the Server's binary channel here. The renderer's CSP stays scoped to its App.
class ChannelRelay {
  private readonly socket: WebSocket;
  private readonly timer: ReturnType<typeof setTimeout>;
  private closed = false;

  public constructor(
    private readonly port: MessagePortMain,
    url: string,
  ) {
    this.socket = new WebSocket(url);
    this.socket.binaryType = 'arraybuffer';
    this.timer = setTimeout(
      () => this.end(`No answer at ${url}`),
      channelConnectTimeoutMs,
    );
    this.read(url);
    this.write();
  }

  private read(url: string): void {
    this.socket.addEventListener('open', () => {
      clearTimeout(this.timer);
      this.port.postMessage({ kind: 'open' });
    });
    this.socket.addEventListener('message', ({ data }) => {
      this.port.postMessage({ kind: 'data', data });
    });
    this.socket.addEventListener('error', (event) => {
      const base = `Could not connect to ${url}`;

      this.end(
        'message' in event && typeof event.message === 'string' && event.message
          ? `${base}. ${event.message}`
          : base,
      );
    });
    this.socket.addEventListener('close', () => this.end(), { once: true });
  }

  private write(): void {
    this.port.on('message', ({ data }) => {
      if (
        data instanceof Uint8Array &&
        this.socket.readyState === WebSocket.OPEN
      )
        this.socket.send(new Uint8Array(data));
    });
    this.port.on('close', () => this.close());
    this.port.start();
  }

  private end(message?: string): void {
    if (this.closed) return;

    this.port.postMessage({ kind: 'closed', message });
    this.port.close();
    this.close();
  }

  private close(): void {
    if (this.closed) return;

    this.closed = true;
    clearTimeout(this.timer);
    this.socket.close();
  }
}

export function handlePairingChannel(origin: string): void {
  ipcMain.handle('pairing:device-key', (event): string => {
    if (!isTrustedWindow(event, origin))
      throw new Error('Untrusted Device Key request');

    return deviceKey();
  });

  ipcMain.on(
    'pairing:channel',
    (event, input: z.input<typeof Address>): void => {
      const [port] = event.ports;

      if (!port) return;

      try {
        if (!isTrustedWindow(event, origin))
          throw new Error('Untrusted channel request');

        new ChannelRelay(port, channelUrl(Address.parse(input)));
      } catch (cause) {
        port.postMessage({
          kind: 'closed',
          message:
            cause instanceof Error
              ? cause.message
              : 'Could not open the channel',
        });
        port.close();
      }
    },
  );
}
