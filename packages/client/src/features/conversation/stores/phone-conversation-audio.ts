import type { setAudioModeAsync } from 'expo-audio';

type ConfigureAudio = typeof setAudioModeAsync;

export function configureConversationAudio(
  configure: ConfigureAudio,
): Promise<void> {
  return configure({
    playsInSilentMode: true,
    allowsRecording: true,
    shouldRouteThroughEarpiece: false,
    interruptionMode: 'doNotMix',
    shouldPlayInBackground: true,
    allowsBackgroundRecording: true,
  }).catch((cause: unknown) => {
    const message = cause instanceof Error ? cause.message : String(cause);

    console.error('Could not configure iPhone Conversation audio', message);
  });
}

// Set the audio mode before WebRTC opens the microphone, even if no remote track has arrived yet.
export async function openPhoneCapture<Stream>(
  configure: ConfigureAudio,
  capture: () => Promise<Stream>,
): Promise<Stream> {
  await configureConversationAudio(configure);

  return capture();
}
