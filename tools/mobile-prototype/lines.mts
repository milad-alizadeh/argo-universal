// A child process that takes one JSON object a line and gives one back, in order. Both hosts
// and the Mac compositor are driven this way.
import { type ChildProcess, spawn } from 'node:child_process';
import { openSync } from 'node:fs';
import { createInterface } from 'node:readline';

export class Lines {
  readonly process: ChildProcess;
  private readonly waiting: {
    resolve: (value: Record<string, unknown>) => void;
    reject: (error: Error) => void;
  }[] = [];
  private ended: Error | undefined;

  constructor(
    command: string,
    words: string[],
    options: { env?: Record<string, string>; cwd?: string; log?: string },
  ) {
    const errors = options.log ? openSync(options.log, 'w') : 'ignore';
    this.process = spawn(command, words, {
      env: options.env,
      cwd: options.cwd,
      stdio: ['pipe', 'pipe', errors],
    });
    if (!this.process.stdout) throw new Error('no output pipe');
    createInterface({ input: this.process.stdout }).on('line', (line) => {
      // The app may print lines of its own; an answer is a JSON object.
      if (line.startsWith('{'))
        this.waiting
          .shift()
          ?.resolve(JSON.parse(line) as Record<string, unknown>);
    });
    this.process.on('exit', (code, signal) => {
      this.ended = new Error(`${command} ended with ${signal ?? code}`);
      for (const waiter of this.waiting.splice(0)) waiter.reject(this.ended);
    });
  }

  /** The next answer. Call with no order to wait for a line the process sends unasked. */
  ask(order?: Record<string, unknown>): Promise<Record<string, unknown>> {
    if (this.ended) return Promise.reject(this.ended);
    return new Promise((resolve, reject) => {
      this.waiting.push({ resolve, reject });
      if (order) this.process.stdin?.write(`${JSON.stringify(order)}\n`);
    });
  }

  async close(): Promise<void> {
    if (this.ended) return;
    const gone = new Promise((done) => this.process.once('exit', done));
    this.process.stdin?.end();
    const timer = setTimeout(() => this.process.kill('SIGKILL'), 20_000);
    await gone;
    clearTimeout(timer);
  }
}
