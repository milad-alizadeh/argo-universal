import { EventEmitter, once } from 'node:events';
import {
  authTerminalOutputLimit,
  type AgentAuthTerminalFrame,
  type AgentAuthTerminalInput,
} from '@repo/contracts';
import { waitForTerminalExit } from '../../lib/terminal-match';
import type {
  AgentLaunch,
  LaunchLoginTerminal,
  LoginTerminalProcess,
} from '../agent-launch';
import { terminalSuccessPatterns } from '../vendor';
import { signInLink } from './sign-in-link';
import { launchLoginTerminal } from './terminal-process';
import {
  applyTerminalInput,
  type TerminalResult,
  terminalSucceeded,
} from './terminal-program';

type TerminalRun = {
  launch: AgentLaunch;
  methodId: string;
  signal: AbortSignal;
};

export class AuthTerminal {
  private output = '';
  private readonly outputChanges = new EventEmitter();
  private child?: LoginTerminalProcess;
  private readonly started = Promise.withResolvers<LoginTerminalProcess>();
  private closed = false;
  private finishing = false;
  private exitCode?: number;
  private checkOutput?: () => void;
  private readonly overflow = Promise.withResolvers<never>();
  private printedLink?: string;
  public constructor(
    private readonly launcher: LaunchLoginTerminal = launchLoginTerminal,
    // Called once, when the program has printed the page the person signs in on.
    private readonly linked: () => void = (): void => {},
  ) {
    this.outputChanges.setMaxListeners(0);
    void this.overflow.promise.catch(() => {});
    void this.started.promise.catch(() => {});
  }
  public async run(input: TerminalRun): Promise<void> {
    input.signal.throwIfAborted();

    try {
      await this.start(input.launch);
      await this.wait(input);
    } finally {
      await this.finishRun();
    }
  }
  private async finishRun(): Promise<void> {
    this.started.reject(new Error('Sign-in terminal did not start'));
    this.finishing = true;
    this.checkOutput = undefined;

    try {
      await this.child?.close();
    } finally {
      this.closed = true;
      this.outputChanges.emit('change');
    }
  }
  private async start(launch: AgentLaunch): Promise<void> {
    this.child = await this.launcher(launch, (text) => this.append(text));
    this.started.resolve(this.child);
  }
  public active(): boolean {
    return !!this.child && !this.finishing;
  }
  // Releases the program even when its caller stopped waiting for it.
  public async close(): Promise<void> {
    await this.child?.close();
  }
  // ADR-0016 finite budgets: output is capped at the frame limit.
  private append(text: string): void {
    if (this.output.length + text.length > authTerminalOutputLimit) {
      this.overflow.reject(
        new Error('The sign-in terminal exceeded its output limit.'),
      );

      return;
    }

    this.output += text;
    this.findLink();
    this.outputChanges.emit('change');
    this.checkOutput?.();
  }
  private findLink(): void {
    if (this.printedLink) return;
    this.printedLink = signInLink(this.output);

    if (this.printedLink) this.linked();
  }
  // The page the program asks the person to open, once it has printed one.
  public link(): string | undefined {
    return this.printedLink;
  }
  private async wait(run: TerminalRun): Promise<void> {
    const { signal } = run;

    const abort = (): void => {
      void this.child?.close().catch(() => {});
    };

    signal.addEventListener('abort', abort, { once: true });

    try {
      signal.throwIfAborted();
      this.finish(await this.settle(run));
    } finally {
      signal.removeEventListener('abort', abort);
    }
  }
  // A cancelled attempt reports the cancellation, not the closed terminal it caused.
  private async settle(run: TerminalRun): Promise<TerminalResult> {
    try {
      return await this.waitForResult(run);
    } finally {
      run.signal.throwIfAborted();
    }
  }
  private waitForResult({
    launch,
    methodId,
    signal,
  }: TerminalRun): Promise<TerminalResult> {
    const settled = new AbortController();
    const pending = AbortSignal.any([signal, settled.signal]);
    const matched = this.matchOutput(terminalSuccessPatterns(launch, methodId));

    return Promise.race([
      this.requireChild().exited,
      matched.then(async (): Promise<'matched'> => {
        await waitForTerminalExit(pending);

        return 'matched';
      }),
      this.overflow.promise,
    ]).finally(() => settled.abort());
  }
  private matchOutput(patterns: readonly string[]): Promise<void> {
    return new Promise((resolve) => {
      if (!patterns.length) return;

      this.checkOutput = (): void => {
        if (!patterns.some((pattern) => this.output.includes(pattern))) return;

        this.checkOutput = undefined;
        resolve();
      };

      this.checkOutput();
    });
  }
  private finish(result: TerminalResult): void {
    if (result === 'matched') return;
    this.exitCode = result.exitCode;

    if (!terminalSucceeded(result))
      throw new Error(
        `Login command failed with exit code: ${result.exitCode}`,
      );
  }
  public read(cursor: number): AgentAuthTerminalFrame {
    if (cursor > this.output.length) throw new Error('Invalid terminal cursor');

    const frame: AgentAuthTerminalFrame = {
      cursor: this.output.length,
      output: this.output.slice(cursor),
      closed: this.closed,
    };

    if (this.exitCode !== undefined) frame.exitCode = this.exitCode;

    return frame;
  }
  // The output buffer is the replay source. Notifications only wake an idle reader.
  public async *watch(
    cursor: number,
    signal: AbortSignal,
  ): AsyncGenerator<AgentAuthTerminalFrame> {
    let next = cursor;

    while (!signal.aborted) {
      const frame = this.read(next);

      if (!frame.output && !frame.closed) {
        await this.waitForOutput(signal);

        continue;
      }

      next = frame.cursor;
      yield frame;

      if (frame.closed) return;
    }
  }
  private async waitForOutput(signal: AbortSignal): Promise<void> {
    try {
      await once(this.outputChanges, 'change', { signal });
    } catch (cause) {
      if (!signal.aborted) throw cause;
    }
  }
  // The App's terminal shows once the sign-in is pending: input sent while the program starts reaches it once it has.
  public input(input: AgentAuthTerminalInput): void {
    if (this.child || this.closed)
      applyTerminalInput(this.requireChild(), input);
    else
      void this.started.promise.then(
        (child) => applyTerminalInput(child, input),
        () => {},
      );
  }
  private requireChild(): LoginTerminalProcess {
    if (!this.child || this.closed)
      throw new Error('Sign-in terminal is not running');

    return this.child;
  }
}
