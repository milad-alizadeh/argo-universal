/*
 * A platform's Screen share: the system asks the person each time it starts, and the capturer keeps only the newest
 * frame in memory, on this Device, until it stops. Nothing streams anywhere; a frame leaves only when the Server asks.
 */
export interface ScreenCapturer {
  // Shows the system's own consent prompt; true once the person allowed it and frames are arriving.
  start: () => Promise<boolean>;
  // The newest frame as a base64 JPEG no longer than 1,280 px on its long side, or null when there is none.
  frame: () => Promise<string | null>;
  stop: () => void;
  // The system ended the share itself: the screen locked, or the person stopped it from the system's own control.
  onStopped: (listener: () => void) => () => void;
}
