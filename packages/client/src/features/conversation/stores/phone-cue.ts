import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import type { ConversationCue } from '../types/conversation-environment';
import { conversationCueSources } from './conversation-cue-sources';

const players = new Map<ConversationCue, AudioPlayer>();

/*
 * One player per cue while a call runs. expo-audio deactivates the audio session when a player without
 * keepAudioSessionActive finishes, which would stop the call's microphone and voice; releasing all cue players once the
 * call ends unregisters every activity keeper so AVAudioSession can power down outside calls.
 */
function playerOf(cue: ConversationCue): AudioPlayer {
  const existing = players.get(cue);

  if (existing) return existing;

  const player = createAudioPlayer(conversationCueSources[cue], {
    keepAudioSessionActive: true,
  });

  players.set(cue, player);

  return player;
}

export function releasePhoneCues(): void {
  for (const player of players.values()) {
    player.pause();
    player.remove();
  }

  players.clear();
}

/*
 * Plays a call's cue in the call's own audio session, on the route the voice plays on, so it mixes with the voice
 * and never interrupts it.
 */
export function playPhoneCue(cue: ConversationCue, volume: number): void {
  const player = playerOf(cue);
  player.volume = volume;
  player
    .seekTo(0)
    .then(() => player.play())
    .catch((cause: unknown) =>
      console.error('Could not play a Conversation cue', cause),
    );
}
