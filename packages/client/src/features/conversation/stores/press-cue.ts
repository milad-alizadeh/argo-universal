// A Start pressed this long ago answers no call that connects now: the press's own placing has long given up.
const pressCueLimitMs = 30_000;

/*
 * The start cue a press plays before the call it places has a microphone. It plays once per press, waits for the last
 * call's ended cue to finish, and tells the connection whether the call that connects or closes was heard starting.
 */
export class PressCue {
  private pressedAt: number | undefined;
  private endedCueEndsAt = 0;
  private delayed: ReturnType<typeof setTimeout> | undefined;

  public constructor(
    private readonly play: () => void,
    // How long the cue reaches an open microphone, and how long the ended cue plays.
    private readonly timing: { ringMs: number; endedMs: number },
  ) {}

  public press(): void {
    if (this.pending()) return;

    const wait = Math.max(0, this.endedCueEndsAt - Date.now());
    this.pressedAt = Date.now() + wait;

    if (wait === 0) return this.play();

    this.delayed = setTimeout(() => {
      this.delayed = undefined;
      this.play();
    }, wait);
  }

  // A microphone opened while the press's cue still rings sends silence until it has rung out.
  public silenceWhileRinging(held: {
    holdMicrophone: (ms: number) => void;
  }): void {
    const ringing =
      this.pressedAt === undefined
        ? 0
        : this.pressedAt + this.timing.ringMs - Date.now();

    if (ringing > 0) held.holdMicrophone(ringing);
  }

  // The call connected: whether its press already played the start cue. The press is spent either way.
  public takeForConnect(): boolean {
    const pressed = this.pending();
    this.pressedAt = undefined;

    return pressed;
  }

  // The call closed: whether its start cue was heard, so its ended cue plays. A cue still waiting never plays.
  public takeForClose(): boolean {
    const heard = this.pending() && !this.delayed;
    clearTimeout(this.delayed);
    this.delayed = undefined;
    this.pressedAt = undefined;

    return heard;
  }

  public endedCuePlayed(): void {
    this.endedCueEndsAt = Date.now() + this.timing.endedMs;
  }

  // A press whose call has neither connected nor closed: a second tap is the same press.
  private pending(): boolean {
    return (
      this.pressedAt !== undefined &&
      Date.now() - this.pressedAt <= pressCueLimitMs
    );
  }
}
