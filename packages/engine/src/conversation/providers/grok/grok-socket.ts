import { WebSocket } from 'ws';
import { grokConnectReason, grokUnavailableReason } from './grok-reasons';

export interface GrokSocket {
  send(data: string | Buffer): void;
  close(): void;
}

export type GrokSocketHandlers = {
  url: string;
  token: string;
  onText: (text: string) => void;
  onBinary: (packet: Buffer) => void;
  onClose: () => void;
};

const bufferOf = (data: Buffer | ArrayBuffer | Buffer[]): Buffer => {
  if (Buffer.isBuffer(data)) return data;

  if (Array.isArray(data)) return Buffer.concat(data);

  return Buffer.from(data);
};

const unauthorized = 401;

const forbidden = 403;

const refused = (status: number): string =>
  status === unauthorized || status === forbidden
    ? grokUnavailableReason
    : grokConnectReason;

// Opens the realtime socket. The token is the Authorization header and nowhere else. A 401 or 403 is unavailable.
export function connectGrokSocket(
  handlers: GrokSocketHandlers,
): Promise<GrokSocket> {
  return new Promise((resolve, reject) => {
    let settled = false;

    const fail = (reason: string): void => {
      if (settled) return;
      settled = true;
      reject(new Error(reason));
    };

    const socket = new WebSocket(handlers.url, {
      headers: { Authorization: `Bearer ${handlers.token}` },
    });

    socket.on('unexpected-response', (_request, response) => {
      const status = response.statusCode ?? 0;
      response.resume();
      fail(refused(status));
      socket.terminate();
    });
    socket.on('error', () => fail(grokConnectReason));
    socket.on('open', () => {
      if (settled) return;
      settled = true;
      socket.on('message', (data, isBinary) => {
        const packet = bufferOf(data);

        if (isBinary) handlers.onBinary(packet);
        else handlers.onText(packet.toString('utf8'));
      });
      socket.on('close', () => handlers.onClose());
      resolve({
        send: (data): void => {
          if (socket.readyState === WebSocket.OPEN) socket.send(data);
        },
        close: (): void => socket.close(),
      });
    });
  });
}
