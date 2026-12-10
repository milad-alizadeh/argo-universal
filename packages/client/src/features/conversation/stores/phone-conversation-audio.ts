import type { setAudioModeAsync } from 'expo-audio';

type ConfigureAudio = typeof setAudioModeAsync;

/*
 * iOS plays no haptics while its audio session records, and a call records the whole time, so once the mode is set the
 * session is allowed haptics again (`allowHaptics`, native). Without it, mute, unmute and End would be felt as nothing.
 */
export function configureConversationAudio(
  configure: ConfigureAudio,
  allowHaptics?: () => void,
): Promise<void> {
  return configure({
    playsInSilentMode: true,
    allowsRecording: true,
    shouldRouteThroughEarpiece: false,
    interruptionMode: 'doNotMix',
    shouldPlayInBackground: true,
    allowsBackgroundRecording: true,
  })
    .then(() => allowHaptics?.())
    .catch((cause: unknown) => {
      const message = cause instanceof Error ? cause.message : String(cause);

      console.error('Could not configure iPhone Conversation audio', message);
    });
}

// Set the audio mode before WebRTC opens the microphone, even if no remote track has arrived yet.
export async function openPhoneCapture<Stream>(
  configure: ConfigureAudio,
  capture: () => Promise<Stream>,
  allowHaptics?: () => void,
): Promise<Stream> {
  await configureConversationAudio(configure, allowHaptics);
  const stream = await capture();
  // WebRTC sets up the session again as it opens the microphone, so haptics are allowed once more after it.
  allowHaptics?.();

  return stream;
}

export interface AudioInterruptionRecovery {
  reactivate?: () => void;
  allowHaptics?: () => void;
}

/*
 * When iOS ends an audio session interruption (phone call, Siri, alarm), AVAudioSession remains deactivated until
 * reactivated and reconfigured for background recording and playback.
 */
export async function recoverPhoneAudioAfterInterruption(
  state: string,
  configure: ConfigureAudio,
  hooks: AudioInterruptionRecovery = {},
): Promise<void> {
  if (state !== 'ended' && !state.startsWith('ended,')) return;

  hooks.reactivate?.();
  await configureConversationAudio(configure, hooks.allowHaptics);
}
