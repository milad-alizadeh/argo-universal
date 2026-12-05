import { expect, test } from 'vitest';
import {
  mockWebSocket,
  pairedComputerName,
  pairedIp,
  pairedPort,
} from './websocket-report.mocks';

interface IdentityQuery {
  id: number;
  method: 'query';
  params: { path: 'system.info' };
}

const identityQuery = (id: number): IdentityQuery => ({
  id,
  method: 'query',
  params: { path: 'system.info' },
});

test('answers each Server identity query in a WebSocket batch', async () => {
  const restore = mockWebSocket();
  const socket = new WebSocket(`ws://${pairedIp}:${pairedPort}`);
  const replies: unknown[] = [];

  socket.addEventListener('message', ({ data }) => {
    if (typeof data === 'string') replies.push(JSON.parse(data));
  });

  try {
    await new Promise<void>((resolve) => {
      socket.addEventListener('open', () => resolve(), { once: true });
    });

    socket.send(JSON.stringify(identityQuery(1)));
    socket.send(JSON.stringify([identityQuery(2), identityQuery(3)]));

    await expect
      .poll(() => replies)
      .toEqual([
        { id: 1, result: { data: { name: pairedComputerName } } },
        { id: 2, result: { data: { name: pairedComputerName } } },
        { id: 3, result: { data: { name: pairedComputerName } } },
      ]);
  } finally {
    socket.close();
    restore();
  }
});
