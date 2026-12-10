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

/*
 * Reset iOS audio out of full-duplex playAndRecord once a Conversation ends so AVAudioSession and WebRTC do not keep
 * audio hardware DSP awake while the person uses other screens.
 */
export function deactivateConversationAudio(
  configure: ConfigureAudio,
  deactivate?: () => void,
  shouldFinish: () => boolean = (): boolean => true,
): Promise<void> {
  return configure({
    playsInSilentMode: false,
    allowsRecording: false,
    shouldRouteThroughEarpiece: false,
    interruptionMode: 'mixWithOthers',
    shouldPlayInBackground: false,
    allowsBackgroundRecording: false,
  })
    .then(() => {
      if (shouldFinish()) deactivate?.();
    })
    .catch((cause: unknown) => {
      const message = cause instanceof Error ? cause.message : String(cause);

      console.error('Could not deactivate iPhone Conversation audio', message);
    });
}

/*
 * Tracks active iPhone call audio users (microphone and peer) so teardown runs once when the last one closes and is
 * skipped if a new call starts before async teardown finishes.
 */
export class ConversationAudioHold {
  private active = 0;
  private generation = 0;

  public constructor(
    private readonly onIdle: (isCurrent: () => boolean) => void,
  ) {}

  public acquire(): () => void {
    this.active += 1;
    this.generation += 1;
    let released = false;

    return (): void => {
      if (released) return;
      released = true;
      this.active -= 1;

      if (this.active > 0) return;

      const closedAt = this.generation;
      this.onIdle(() => this.active === 0 && this.generation === closedAt);
    };
  }
}
