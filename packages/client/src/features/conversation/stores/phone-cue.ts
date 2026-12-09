import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import type { ConversationCue } from '../types/conversation-environment';
import { conversationCueSources } from './conversation-cue-sources';

const players = new Map<ConversationCue, AudioPlayer>();

/*
 * One player per cue for the App's life. expo-audio deactivates the audio session when a player finishes or is
 * released, which would stop the call's microphone and voice; a player that keeps the session active never does.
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
