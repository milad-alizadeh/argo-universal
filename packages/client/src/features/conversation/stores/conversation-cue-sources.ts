import callEnded from '../assets/call-ended.wav';
import callStart from '../assets/call-start.wav';
import mute from '../assets/mute.wav';
import unmute from '../assets/unmute.wav';
import type { ConversationCue } from '../types/conversation-environment';

/*
 * Each cue's sound, bundled with the App: 16-bit mono WAV at 44.1 kHz, which browsers, Electron, iOS and Android all
 * play. Raised 7.55 dB so the loudest 400 ms matches the GPT-Live voice previews. The person's volume still scales them.
 */
export const conversationCueSources: Record<ConversationCue, number | string> =
  {
    start: callStart,
    ended: callEnded,
    mute,
    unmute,
  };
