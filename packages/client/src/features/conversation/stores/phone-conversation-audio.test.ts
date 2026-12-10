import type { setAudioModeAsync } from 'expo-audio';
import { expect, it, vi } from 'vitest';
import {
  configureConversationAudio,
  ConversationAudioHold,
  deactivateConversationAudio,
  openPhoneCapture,
  recoverPhoneAudioAfterInterruption,
} from './phone-conversation-audio';

it('configures background recording and playback before iPhone microphone capture', async () => {
  const mode = Promise.withResolvers<void>();
  const configure = vi.fn<typeof setAudioModeAsync>(() => mode.promise);
  const capture = vi.fn<() => Promise<string>>().mockResolvedValue('stream');

  const opening = openPhoneCapture(configure, capture);
  expect(configure).toHaveBeenCalledWith(
    expect.objectContaining({
      allowsRecording: true,
      allowsBackgroundRecording: true,
      shouldPlayInBackground: true,
    }),
  );
  expect(capture).not.toHaveBeenCalled();

  mode.resolve();
  await expect(opening).resolves.toBe('stream');
});

// iOS keeps haptics silent while a session records; a call records the whole time it runs, so each setup allows them.
it('allows haptics during recording once each audio setup has applied', async () => {
  const mode = Promise.withResolvers<void>();
  const order: string[] = [];

  const configure = vi.fn<typeof setAudioModeAsync>(() => {
    order.push('configure');

    return mode.promise;
  });

  const configuring = configureConversationAudio(configure, () =>
    order.push('allow haptics'),
  );

  expect(order).toEqual(['configure']);
  mode.resolve();
  await configuring;

  expect(order).toEqual(['configure', 'allow haptics']);
});

it('allows haptics again once WebRTC has opened the microphone', async () => {
  const order: string[] = [];

  const configure = vi.fn<typeof setAudioModeAsync>(async () => {
    order.push('configure');
  });

  const capture = async (): Promise<string> => {
    order.push('capture');

    return 'stream';
  };

  await openPhoneCapture(configure, capture, () => order.push('allow'));

  expect(order).toEqual(['configure', 'allow', 'capture', 'allow']);
});

it('leaves haptics as they were when the audio setup failed', async () => {
  const configure = vi
    .fn<typeof setAudioModeAsync>()
    .mockRejectedValue(new Error('Session busy'));

  const allow = vi.fn<() => void>();
  const reported = vi.spyOn(console, 'error').mockImplementation(() => {});

  await configureConversationAudio(configure, allow);

  expect(allow).not.toHaveBeenCalled();
  reported.mockRestore();
});

it('does nothing when an iOS audio interruption begins', async () => {
  const order: string[] = [];

  const configure = vi.fn<typeof setAudioModeAsync>(async () => {
    order.push('configure');
  });

  await recoverPhoneAudioAfterInterruption('began', configure, {
    reactivate: () => order.push('reactivate'),
    allowHaptics: () => order.push('allow'),
  });

  expect(order).toEqual([]);
});

it.each(['ended,should-resume', 'ended'] as const)(
  'reactivates and reconfigures iOS audio when an interruption reports %s',
  async (state) => {
    const order: string[] = [];

    const configure = vi.fn<typeof setAudioModeAsync>(async () => {
      order.push('configure');
    });

    await recoverPhoneAudioAfterInterruption(state, configure, {
      reactivate: () => order.push('reactivate'),
      allowHaptics: () => order.push('allow'),
    });

    expect(order).toEqual(['reactivate', 'configure', 'allow']);
  },
);

it('resets iOS audio mode out of recording and deactivates the session after a call ends', async () => {
  const order: string[] = [];

  const configure = vi.fn<typeof setAudioModeAsync>(async () => {
    order.push('configure');
  });

  await deactivateConversationAudio(configure, () => order.push('deactivate'));

  expect(configure).toHaveBeenCalledWith(
    expect.objectContaining({
      playsInSilentMode: false,
      allowsRecording: false,
      shouldPlayInBackground: false,
      allowsBackgroundRecording: false,
      interruptionMode: 'mixWithOthers',
    }),
  );
  expect(order).toEqual(['configure', 'deactivate']);
});

it('skips native deactivation when a new call starts before async teardown finishes', async () => {
  const mode = Promise.withResolvers<void>();
  const configure = vi.fn<typeof setAudioModeAsync>(() => mode.promise);
  const deactivate = vi.fn<() => void>();
  let current = true;

  const deactivating = deactivateConversationAudio(
    configure,
    deactivate,
    () => current,
  );

  current = false;
  mode.resolve();
  await deactivating;

  expect(deactivate).not.toHaveBeenCalled();
});

it('runs idle teardown once after the last call audio user releases', () => {
  const onIdle = vi.fn<(isCurrent: () => boolean) => void>();
  const hold = new ConversationAudioHold(onIdle);
  const releaseMic = hold.acquire();
  const releasePeer = hold.acquire();

  releaseMic();
  releaseMic();
  expect(onIdle).not.toHaveBeenCalled();

  releasePeer();
  releasePeer();
  expect(onIdle).toHaveBeenCalledTimes(1);
});

it('invalidates an in-flight idle teardown check when a new call acquires audio', () => {
  let checkCurrent: (() => boolean) | undefined;

  const hold = new ConversationAudioHold((isCurrent) => {
    checkCurrent = isCurrent;
  });

  const releaseFirst = hold.acquire();
  releaseFirst();
  expect(checkCurrent?.()).toBe(true);

  const releaseSecond = hold.acquire();
  expect(checkCurrent?.()).toBe(false);
  releaseSecond();
});
