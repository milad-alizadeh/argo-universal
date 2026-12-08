import type { ScreenCapturer } from './screen-capturer-types';

const bridge = globalThis.window?.argo?.screenShare;

/*
 * The desktop App's Screen share on macOS: Apple's own content sharing picker asks the person, and the desktop App takes
 * a picture of what they picked only when the Server asks. A browser tab, or a desktop App on another system, offers none.
 */
export const screenCapturer: ScreenCapturer | null = bridge
  ? {
      start: () => bridge.pick(),
      frame: () => bridge.frame(),
      stop: () => bridge.stop(),
      onStopped: (listener) => bridge.onStopped(listener),
    }
  : null;
