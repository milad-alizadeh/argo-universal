import type { SessionNewInput } from '@repo/contracts';
import {
  type EmptySessionPorts,
  promptShowTimeoutMs,
  startingSlowlyMs,
} from './empty-session-types';

/*
 * Choosing the reader's options; then the first prompt goes, the Feed shows it, and the Session page takes over, unless the reader left once the Session existed.
 * A reader who stops waiting on a slow start leaves it `abandoned` until the Server answers: Send opens nothing while that Session may still start with the prompt.
 */
type Phase =
  | 'choosing'
  | 'sending'
  | 'abandoned'
  | 'showing'
  | 'handedOff'
  | 'left';

export interface HandOffHost {
  ports: () => EmptySessionPorts;
  emit: () => void;
  // The prompt went nowhere: it goes back to the Composer.
  failed: (cause: unknown) => void;
  // The reader stopped waiting: the prompt goes back to the Composer.
  stoppedWaiting: () => void;
}

// Starts a Conversation in the Session once it exists.
export type CallStart = (sessionId: string) => void;

// The first prompt's way from Send to the Session page.
export class FirstPromptHandOff {
  private current: Phase = 'choosing';
  // The Session the first prompt went to, which the Session page takes over.
  private promptedId: string | undefined;
  private promptShown = false;
  // A screen that was left hands nothing on: the Session page that took its place keeps its own Session.
  private stopped = false;
  private showTimer: ReturnType<typeof setTimeout> | undefined;
  private slowTimer: ReturnType<typeof setTimeout> | undefined;
  private slow = false;

  public constructor(private readonly host: HandOffHost) {}

  public get phase(): Phase {
    return this.current;
  }

  public get sessionId(): string | undefined {
    return this.promptedId;
  }

  // Send has waited past `startingSlowlyMs` and the Server has not answered.
  public get startingSlowly(): boolean {
    return this.slow;
  }

  // The Server creates the selected checkout and Session, applies options and sends.
  public create(input: SessionNewInput, call?: CallStart): void {
    this.current = 'sending';
    this.armSlowTimer();
    this.host.emit();

    this.host
      .ports()
      .open(input)
      .then(
        ({ sessionId }) => this.created(sessionId, call),
        (cause: unknown) => this.failed(cause),
      );
  }

  // A Session opened for a call has no prompt to wait for: the page goes to it at once, and the call starts there.
  private created(sessionId: string, call: CallStart | undefined): void {
    this.settled();

    if (this.current === 'abandoned') {
      this.startedAfterStop();

      return;
    }

    this.promptedId = sessionId;

    if (call) this.promptShown = true;
    this.showPrompt();
    call?.(sessionId);
  }

  // The opened Session's Feed holds the first prompt, so the Session page can show it from its first frame.
  public feedShowsPrompt(): void {
    this.promptShown = true;

    if (this.current === 'showing') this.handOff();
  }

  // A screen shown again while Send waits keeps its deadline.
  public start(): void {
    this.stopped = false;

    if (this.current === 'sending' && !this.slow) this.armSlowTimer();
  }

  // The reader stops waiting on a start the Server has not answered: the prompt goes back, and Send waits for that answer.
  public stopWaiting(): void {
    if (this.current !== 'sending') return;
    this.settled();
    this.current = 'abandoned';
    this.host.stoppedWaiting();
  }

  public stop(): void {
    this.stopped = true;
    clearTimeout(this.showTimer);
    clearTimeout(this.slowTimer);

    if (this.current === 'showing') this.leave();
  }

  private armSlowTimer(): void {
    clearTimeout(this.slowTimer);
    this.slowTimer = setTimeout(() => this.startsSlowly(), startingSlowlyMs);
  }

  private startsSlowly(): void {
    this.slow = true;
    this.host.emit();
  }

  private settled(): void {
    clearTimeout(this.slowTimer);
    this.slow = false;
  }

  // The Session the reader stopped waiting for started with the prompt: it stays on the Server, and Composer forgets the sent draft so it is not sent twice.
  private startedAfterStop(): void {
    this.current = 'choosing';
    this.host.ports().forgetSentDraft();
    this.host.emit();
  }

  private failed(cause: unknown): void {
    this.settled();

    // The reader stopped waiting and has the prompt back already.
    if (this.current === 'abandoned') {
      this.current = 'choosing';
      this.host.emit();

      return;
    }

    this.current = 'choosing';
    this.promptedId = undefined;
    this.promptShown = false;
    this.host.failed(cause);
  }

  // The Session page takes over once the Feed it starts from holds the prompt, so the prompt never drops out.
  private showPrompt(): void {
    this.current = 'showing';

    if (this.stopped) {
      this.leave();

      return;
    }

    if (this.promptShown) {
      this.handOff();

      return;
    }

    this.showTimer = setTimeout(() => this.handOff(), promptShowTimeoutMs);
    this.host.emit();
  }

  // The Session has the prompt, so New Session must not offer it again; nothing navigates.
  private leave(): void {
    this.current = 'left';
    this.host.ports().forgetSentDraft();
  }

  private handOff(): void {
    clearTimeout(this.showTimer);
    const sessionId = this.handOffId();

    if (sessionId === undefined) return;

    // New Session's page is gone, so no page took the Session: it stays on the Server, as if the reader had left.
    if (!this.host.ports().handOff(sessionId)) {
      this.leave();
      this.host.emit();

      return;
    }

    this.current = 'handedOff';
    this.host.ports().clearDraft();
    this.host.emit();
  }

  // The Session to hand on, unless the screen was left or it went already.
  private handOffId(): string | undefined {
    return this.stopped || this.current === 'handedOff'
      ? undefined
      : this.promptedId;
  }
}
