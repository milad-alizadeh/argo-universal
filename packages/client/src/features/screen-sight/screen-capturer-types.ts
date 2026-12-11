// How a start ended: the person allowed it, declined in the system's own prompt, or the system could not ask.
type ScreenShareStart = 'shared' | 'declined' | 'failed';

/*
 * A platform's Screen share: the system asks the person each time it starts, and the capturer keeps only the newest
 * frame in memory, on this Device, until it stops. Nothing streams anywhere; a frame leaves only when the Server asks.
 */
export interface ScreenCapturer {
  // Shows the system's own consent prompt and answers with the person's choice.
  start: () => Promise<ScreenShareStart>;
  // The newest frame as a base64 JPEG no longer than 1,280 px on its long side, or null when there is none.
  frame: () => Promise<string | null>;
  stop: () => void;
  /*
   * The system ended the share itself: the screen locked, the person stopped it from the system's own control, or a
   * system error. `detail` says which in plain words when the platform reports it.
   */
  onStopped: (listener: (detail?: string) => void) => () => void;
}
