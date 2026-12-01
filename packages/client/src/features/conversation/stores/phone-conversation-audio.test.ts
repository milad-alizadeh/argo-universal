import type { setAudioModeAsync } from 'expo-audio';
import { expect, it, vi } from 'vitest';
import { openPhoneCapture } from './phone-conversation-audio';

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
