import type {
  AgentAuthTerminalFrame,
  AgentAuthTerminalInput,
} from '@repo/contracts';
import type { FitAddon } from '@xterm/addon-fit';
import type { Terminal } from '@xterm/xterm';
import { terminalInputChunks } from './terminal-input';
import type { TerminalReaderProps } from './terminal-props';

export type TerminalRuntimeInput = {
  terminal: Terminal;
  fit: FitAddon;
  props: () => TerminalReaderProps;
  control: (text: string) => string;
};

export class TerminalRuntime {
  private stopped = false;
  private blocked = false;
  private cursor = 0;
  private queue = Promise.resolve();
  private reading = false;
  private readonly observer: ResizeObserver;
  private readonly data: { dispose: () => void };
  public constructor(private readonly input: TerminalRuntimeInput) {
    this.observer = new ResizeObserver(() => this.resize());
    const element = input.terminal.element;

    if (element) this.observer.observe(element.parentElement ?? element);
    this.data = input.terminal.onData((text) => this.send(input.control(text)));
    this.resize();
  }
  public send(text: string): void {
    this.focus();

    for (const chunk of terminalInputChunks(text))
      this.enqueue({ type: 'write', text: chunk });
  }
  public focus(): void {
    if (this.enabled()) this.input.terminal.focus();
  }
  public close(): void {
    this.stopped = true;
    this.observer.disconnect();
    this.data.dispose();
  }
  private enabled(): boolean {
    return this.live() && this.input.props().enabled;
  }
  private live(): boolean {
    return !this.stopped && !this.blocked;
  }
  private enqueue(input: AgentAuthTerminalInput): void {
    if (!this.enabled()) return;
    this.queue = this.queue
      .then(() => this.deliver(input))
      .catch(() =>
        this.fail(
          'Terminal input could not be delivered. Reconnect before continuing.',
        ),
      );
  }
  private async deliver(input: AgentAuthTerminalInput): Promise<void> {
    if (this.enabled()) await this.input.props().onInput(input);
  }
  private resize(): void {
    this.input.fit.fit();
    const { cols, rows } = this.input.terminal;
    this.enqueue({ type: 'resize', cols, rows });
  }
  private async read(): Promise<void> {
    if (this.reading) return;

    this.reading = true;

    try {
      while (this.enabled()) {
        const frame = await this.input.props().onRead(this.cursor);

        if (!frame || this.stopped) return;

        this.receive(frame);
      }
    } catch {
      await this.fail('Terminal output is unavailable. Reconnect to continue.');
    } finally {
      this.reading = false;
    }
  }
  private receive(frame: AgentAuthTerminalFrame): void {
    if (frame.output) this.input.terminal.write(frame.output);
    this.cursor = frame.cursor;

    if (frame.closed) this.close();
  }
  public refresh(): void {
    this.blocked = false;
    this.updateTheme();
    this.input.terminal.options.disableStdin = !this.enabled();

    if (!this.enabled()) return;

    this.resize();
    void this.read();
  }
  private updateTheme(): void {
    const colors = this.input.props().appearance;

    if (!colors) return;
    this.input.terminal.options.theme = {
      background: colors.background,
      foreground: colors.foreground,
      cursor: colors.foreground,
    };
  }
  private async fail(message: string): Promise<void> {
    if (!this.enabled()) return;
    this.blocked = true;
    await this.input.props().onFailure(message);
  }
}
