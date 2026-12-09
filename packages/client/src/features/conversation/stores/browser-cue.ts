import { Asset } from 'expo-asset';
import type { ConversationCue } from '../types/conversation-environment';
import { conversationCueSources } from './conversation-cue-sources';

// The system's speaker, as `setSinkId` names it.
const systemSpeaker = '';

// A browser that cannot choose a speaker plays on the system's.
const toSpeaker = (
  audio: HTMLAudioElement,
  speaker: string | null,
): Promise<void> =>
  typeof audio.setSinkId === 'function'
    ? audio.setSinkId(speaker ?? systemSpeaker).catch(() => {})
    : Promise.resolve();

/*
 * Plays a call's cue on its own audio element, beside the voice's: it starts only once the element is on the chosen
 * speaker, and it never touches the voice's element, so the call's sound plays on.
 */
export function playBrowserCue(
  cue: ConversationCue,
  speaker: string | null,
  volume: number,
): void {
  const audio = new Audio(Asset.fromModule(conversationCueSources[cue]).uri);
  audio.volume = volume;
  void toSpeaker(audio, speaker)
    .then(() => audio.play())
    .catch(() => {});
}
