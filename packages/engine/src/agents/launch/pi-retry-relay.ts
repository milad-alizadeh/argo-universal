/*
 * pi-acp 0.0.34 and 0.0.35 announce that every retry resumed. They do forward
 * extension notifications, so relay a failed retry through that existing RPC event.
 */
export const piRetryRelay = `
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createInterface } from 'node:readline';

const [command, ...args] = process.argv.slice(2);
const pi = spawn(command, args, { stdio: ['pipe', 'pipe', 'inherit'] });

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => pi.kill(signal));
}

pi.stdin.on('error', (error) => {
  if (error.code !== 'EPIPE') throw error;
});
process.stdin.pipe(pi.stdin);
pi.on('close', (code) => {
  process.stdin.destroy();
  process.exitCode = code ?? 1;
});

function relay(line) {
  let event;
  try {
    event = JSON.parse(line);
  } catch {
    return line;
  }

  if (event?.type !== 'auto_retry_end' || event.success !== false) return line;

  if (event.finalError === 'Retry cancelled') return;

  return JSON.stringify({
    type: 'extension_ui_request',
    id: randomUUID(),
    method: 'notify',
    notifyType: 'argo-provider-error',
    message: typeof event.finalError === 'string' && event.finalError.trim()
      ? event.finalError
      : 'The provider still failed after retrying.',
  });
}

for await (const line of createInterface({ input: pi.stdout, crlfDelay: Infinity })) {
  const message = relay(line);
  if (message !== undefined && !process.stdout.write(message + '\\n'))
    await once(process.stdout, 'drain');
}
`;
