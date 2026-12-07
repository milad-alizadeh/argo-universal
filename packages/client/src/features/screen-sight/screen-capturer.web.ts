/// <reference lib="dom" />
import type { ScreenCapturer } from './screen-capturer-types';
import { frameSize } from './screen-frame';

type ShareBridge = NonNullable<NonNullable<Window['argo']>['screenShare']>;

// The macOS system picker asks; one frame a second is all an Agent that thinks in turns needs, and keeps the Mac cool.
const request: DisplayMediaStreamOptions = {
  video: { frameRate: { max: 1 } },
  audio: false,
};

const jpegQuality = 0.7;

// The newest frame, drawn from the playing share into a canvas only when asked, as a base64 JPEG.
function drawFrame(video: HTMLVideoElement): string | null {
  if (!video.videoWidth || !video.videoHeight) return null;

  const { width, height } = frameSize(video.videoWidth, video.videoHeight);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d')?.drawImage(video, 0, 0, width, height);

  return canvas.toDataURL('image/jpeg', jpegQuality).split(',')[1] || null;
}

async function playing(stream: MediaStream): Promise<HTMLVideoElement> {
  const video = document.createElement('video');
  video.muted = true;
  video.srcObject = stream;
  await video.play();

  return video;
}

/*
 * The desktop App's Screen share on macOS: the page holds the one stream the system picker granted, and draws a frame
 * from it only when the Server asks. The stream ends when the person stops it from the menu bar, or the screen locks.
 */
function desktopCapturer(bridge: ShareBridge): ScreenCapturer {
  let shared: { stream: MediaStream; video: HTMLVideoElement } | null = null;
  const stoppedListeners = new Set<() => void>();

  const end = (): void => {
    for (const track of shared?.stream.getTracks() ?? []) track.stop();
    shared = null;
  };

  const endedBySystem = (): void => {
    end();

    for (const listener of stoppedListeners) listener();
  };

  bridge.onLocked(endedBySystem);

  return {
    start: async () => {
      const stream = await navigator.mediaDevices
        .getDisplayMedia(request)
        .catch(() => null);

      if (!stream) return false;
      end();
      shared = { stream, video: await playing(stream) };
      stream.getVideoTracks()[0]?.addEventListener('ended', endedBySystem);

      return true;
    },
    frame: () => Promise.resolve(shared && drawFrame(shared.video)),
    stop: end,
    onStopped: (listener) => {
      stoppedListeners.add(listener);

      return (): void => {
        stoppedListeners.delete(listener);
      };
    },
  };
}

const bridge = globalThis.window?.argo?.screenShare;

// Only the desktop App on macOS has the system picker; a browser tab offers no share.
export const screenCapturer: ScreenCapturer | null = bridge
  ? desktopCapturer(bridge)
  : null;
