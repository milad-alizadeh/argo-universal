import { execFile, spawn } from 'node:child_process';
import { Readable, Writable } from 'node:stream';
import { z } from 'zod';

const commandTimeoutMs = 30_000;

const outputLimit = 16_777_216;

const reasonLines = 2;

// A command's last lines say why it failed.
const reasonOf = (output: string, fallback: string): string =>
  output
    .split('\n')
    .map((line) => line.trim())
    // Peach ends a failure with an invitation to report it, which is not why it failed.
    .filter((line) => line !== '' && !line.startsWith('Stuck?'))
    .slice(-reasonLines)
    .join(' ') || fallback;

interface CommandOptions {
  cwd: string;
  env?: NodeJS.ProcessEnv;
  timeout?: number;
  signal?: AbortSignal;
  // Hears everything the command has printed so far, each time it prints more.
  onOutput?: (printed: string) => void;
}

export const runCommand = (
  file: string,
  args: string[],
  { onOutput, timeout = commandTimeoutMs, ...options }: CommandOptions,
): Promise<string> =>
  new Promise((resolve, reject) => {
    const child = execFile(
      file,
      args,
      { ...options, timeout, maxBuffer: outputLimit },
      (error, stdout, stderr) => {
        // A command given up says nothing of why, so what it printed last is not the reason.
        const said = options.signal?.aborted ? '' : stderr || stdout;

        if (error) reject(new Error(reasonOf(said, error.message)));
        else resolve(stdout);
      },
    );

    if (!onOutput) return;

    let printed = '';

    const heard = (text: string): void => {
      printed += text;
      onOutput(printed);
    };

    child.stdout?.on('data', heard);
    child.stderr?.on('data', heard);
  });

// A program that takes commands on one pipe and answers on another.
export interface PipedProgram {
  input: Writable;
  output: Readable;
  // Settles when it ended, or never started.
  ended: Promise<void>;
  kill: (signal?: NodeJS.Signals) => void;
}

// Starts a program whose third file is its input and whose fourth is its output, as Chrome's `--remote-debugging-pipe` has them.
export function startPiped(file: string, args: string[]): PipedProgram {
  const child = spawn(file, args, {
    stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'],
  });

  // The two pipes asked for above, which Node types as any stream.
  const [, , , input, output] = child.stdio;

  return {
    input: z.instanceof(Writable).parse(input),
    output: z.instanceof(Readable).parse(output),
    ended: new Promise((resolve) => {
      child.once('exit', () => resolve());
      child.once('error', () => resolve());
    }),
    kill: (signal) => void child.kill(signal),
  };
}
