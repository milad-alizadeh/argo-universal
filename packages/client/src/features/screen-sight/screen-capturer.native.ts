import { requireOptionalNativeModule } from 'expo';
import type { ScreenCapturer } from './screen-capturer-types';

// The native Screen share: ScreenCaptureKit on iOS 27 and later, MediaProjection on Android.
interface NativeScreenShare {
  addListener: (
    event: 'onStopped',
    listener: () => void,
  ) => { remove: () => void };
  isAvailable: () => boolean;
  start: () => Promise<boolean>;
  frame: () => Promise<string | null>;
  stop: () => void;
}

const native =
  requireOptionalNativeModule<NativeScreenShare>('ArgoScreenShare');

const nativeCapturer = (share: NativeScreenShare): ScreenCapturer => ({
  start: async () => ((await share.start()) ? 'shared' : 'declined'),
  frame: () => share.frame(),
  stop: () => share.stop(),
  onStopped: (listener) => {
    const subscription = share.addListener('onStopped', listener);

    return (): void => subscription.remove();
  },
});

// Below iOS 27 the module reports itself unavailable, so the App offers no share there.
export const screenCapturer: ScreenCapturer | null = native?.isAvailable()
  ? nativeCapturer(native)
  : null;
