import { AppSocketDiagnostics } from '@repo/contracts/app-web-socket';
import { afterEach, expect, it, vi } from 'vitest';

class Socket extends EventTarget {
  public readyState: WebSocket['readyState'] = WebSocket.OPEN;
  public readonly send = vi.fn<(text: string) => void>();
  public close(code: number, reason: string): void {
    this.readyState = WebSocket.CLOSED;
    this.dispatchEvent(new CloseEvent('close', { code, reason }));
  }
}

const closedLog = 'App connection closed';

interface OpenedSocket {
  socket: Socket;
  diagnostics: AppSocketDiagnostics;
}

function openSocket(): OpenedSocket {
  vi.stubGlobal('WebSocket', { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });
  const socket = new Socket();
  const diagnostics = new AppSocketDiagnostics(socket);

  diagnostics.start();
  socket.dispatchEvent(new Event('open'));

  return { socket, diagnostics };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('allows ten seconds for a pong and logs a close caused by the timeout', () => {
  vi.useFakeTimers();
  const log = vi.spyOn(console, 'info').mockImplementation(() => {});
  const { socket } = openSocket();

  vi.advanceTimersByTime(30_000);
  expect(socket.send).toHaveBeenCalledWith('PING');
  vi.advanceTimersByTime(9999);
  expect(socket.readyState).toBe(WebSocket.OPEN);
  vi.advanceTimersByTime(1);

  expect(log).toHaveBeenCalledWith(closedLog, {
    side: 'App',
    code: 4000,
    reason: 'App pong timeout',
    pongTimedOut: true,
  });
});

it('keeps the socket after a late pong and reports a Server close frame', () => {
  vi.useFakeTimers();
  const log = vi.spyOn(console, 'info').mockImplementation(() => {});
  const { socket } = openSocket();

  vi.advanceTimersByTime(38_000);
  socket.dispatchEvent(new MessageEvent('message', { data: 'PONG' }));
  vi.advanceTimersByTime(2000);
  expect(socket.readyState).toBe(WebSocket.OPEN);
  socket.dispatchEvent(
    new CloseEvent('close', { code: 4001, reason: 'Server pong timeout' }),
  );

  expect(log).toHaveBeenCalledWith(closedLog, {
    side: 'Server',
    code: 4001,
    reason: 'Server pong timeout',
    pongTimedOut: true,
  });
});

it('probes immediately on network change and closes a zombie socket within three seconds', () => {
  vi.useFakeTimers();
  const log = vi.spyOn(console, 'info').mockImplementation(() => {});
  const { socket, diagnostics } = openSocket();

  diagnostics.probe();
  expect(socket.send).toHaveBeenCalledWith('PING');
  vi.advanceTimersByTime(2999);
  expect(socket.readyState).toBe(WebSocket.OPEN);
  vi.advanceTimersByTime(1);

  expect(socket.readyState).toBe(WebSocket.CLOSED);
  expect(log).toHaveBeenCalledWith(closedLog, {
    side: 'App',
    code: 4000,
    reason: 'App pong timeout',
    pongTimedOut: true,
  });
});
