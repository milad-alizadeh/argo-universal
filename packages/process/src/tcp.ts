import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const inspect = promisify(execFile);

const inspectionTimeoutMs = 2_000;

export async function killPortListeners(port: number): Promise<void> {
  const listeners = await inspect('lsof', [
    '-ti',
    `tcp:${port}`,
    '-sTCP:LISTEN',
  ])
    .then(({ stdout }) => stdout.split('\n').map(Number))
    .catch((): number[] => []);

  for (const pid of listeners.filter((id) => Number.isInteger(id) && id > 0))
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      // The listener may have already exited.
    }
}

// lsof can exit nonzero for a PID that went away while still reporting the other PIDs.
async function inspectListeners(args: string[]): Promise<string> {
  return inspect('/usr/sbin/lsof', args, { timeout: inspectionTimeoutMs })
    .then(({ stdout }) => stdout)
    .catch((error: { stdout?: string }) => error.stdout ?? '');
}

// Listeners owned by processes running from this folder. Other Projects' ports are excluded.
export async function listenerPortsIn(root: string): Promise<number[]> {
  const directories = await inspectListeners(['-nP', '-d', 'cwd', '-Fpn']);

  const pids = [
    ...directories.matchAll(/^p(\d+)\nfcwd\nn([^\n]+)$/gmu),
  ].flatMap(([, pid, cwd]) => (cwd === root ? [pid] : []));

  if (pids.length === 0) return [];

  const sockets = await inspectListeners([
    '-nP',
    '-a',
    '-p',
    pids.join(','),
    '-iTCP',
    '-sTCP:LISTEN',
    '-Fn',
  ]);

  const ports = new Set(
    Array.from(sockets.matchAll(/^n[^\n]*:(\d+)$/gmu), ([, port]) =>
      Number(port),
    ),
  );

  return [...ports];
}
