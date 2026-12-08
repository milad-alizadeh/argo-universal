import type { ScreenCapturer } from './screen-capturer-types';

// No platform capturer yet: the iOS 27, Android and Mac capturers bring their own.
export const screenCapturer: ScreenCapturer | null = null;
