import { requireOptionalNativeModule } from 'expo';
import type { ScreenCapturer } from './screen-capturer-types';

// The native Screen share: ScreenCaptureKit on iOS 27 and later, MediaProjection on Android.
interface NativeScreenShare {
  addListener: (
    event: 'onStopped',
    listener: (event: { detail?: string }) => void,
  ) => { remove: () => void };
  isAvailable: () => boolean;
  start: () => Promise<boolean>;
  frame: () => Promise<string | null>;
  stop: () => void;
}

const native =
  requireOptionalNativeModule<NativeScreenShare>('ArgoScreenShare');

const nativeCapturer = (share: NativeScreenShare): ScreenCapturer => ({
  // The device can still refuse or fail a recording after the person allowed it, which is a failure the App shows.
  start: () =>
    share.start().then(
      (allowed) => (allowed ? 'shared' : 'declined'),
      () => 'failed',
    ),
  frame: () => share.frame(),
  stop: () => share.stop(),
  onStopped: (listener) => {
    const subscription = share.addListener('onStopped', ({ detail }) =>
      listener(detail),
    );

    return (): void => subscription.remove();
  },
});

// Below iOS 27 the module reports itself unavailable, so the App offers no share there.
export const screenCapturer: ScreenCapturer | null = native?.isAvailable()
  ? nativeCapturer(native)
  : null;
