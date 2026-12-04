export type TerminalTarget = { name: string } | { shellId: string };

const runPrefix = 'run:';

const shellPrefix = 'terminal:';

type RunKey = `run:${string}`;

type ShellKey = `terminal:${string}`;

export type TerminalKey = RunKey | ShellKey;

export const runTabKey = (name: string): RunKey => `${runPrefix}${name}`;

export const shellTabKey = (id: string): ShellKey => `${shellPrefix}${id}`;

export const isRunKey = (key: string): key is RunKey =>
  key.startsWith(runPrefix);

export const isShellKey = (key: string): key is ShellKey =>
  key.startsWith(shellPrefix);

export function terminalTarget(key: TerminalKey): TerminalTarget {
  return isShellKey(key)
    ? { shellId: key.slice(shellPrefix.length) }
    : { name: key.slice(runPrefix.length) };
}
