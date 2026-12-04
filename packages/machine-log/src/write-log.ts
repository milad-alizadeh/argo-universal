import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

type LogEntry = { home: string; label: string; line: string };

const logFiles = { mkdirSync, appendFileSync };

export function writeLog(
  { home, label, line }: LogEntry,
  files = logFiles,
): void {
  const stamped = `${new Date().toISOString()} ${label} ${process.pid}: ${line}`;
  process.stdout.write(`${stamped}\n`);
  const logsFolder = join(home, 'logs');

  try {
    files.mkdirSync(logsFolder, { recursive: true });
    files.appendFileSync(join(logsFolder, `${label}.log`), `${stamped}\n`);
  } catch (error) {
    // The Writer must be able to log a disk-full failure and keep retrying.
    if (error instanceof Error && 'code' in error && error.code === 'ENOSPC')
      return;
    throw error;
  }
}
