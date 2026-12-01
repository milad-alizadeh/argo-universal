import type * as React from 'react';
import { createElement, useEffect, useState } from 'react';
import type { ComposerConversation } from '#features/composer';
import { ConversationUndertone } from '#features/conversation';
import { syntheticVoiceAudio } from '../../../../mocks/conversation/synthetic-voice-audio';
import { FramedSessionPreview } from './session-detail-view-framed.mocks';
import { idleSession } from './session-detail-view.mocks';

const noop = (): void => {};

// Sound with no microphone and no voice, so the light moves as it would on a call.
const { spectrum } = syntheticVoiceAudio();

// A call as it goes: the person talks, the Agent thinks, the Agent answers, and then nobody speaks.
const turns = [
  { state: 'listening', sound: true },
  { state: 'thinking', sound: false },
  { state: 'talking', sound: true },
  { state: 'listening', sound: false },
] as const;

// How long each part of the rehearsed call lasts.
export const rehearsedTurnMilliseconds = 4000;

function useTurn(): (typeof turns)[number] {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const timer = setInterval(
      () => setIndex((current) => (current + 1) % turns.length),
      rehearsedTurnMilliseconds,
    );

    return (): void => clearInterval(timer);
  }, []);

  return turns[index] ?? turns[0];
}

const conversationOf = (
  turn: (typeof turns)[number],
): ComposerConversation => ({
  kind: 'connected',
  onEnd: noop,
  mutes: {
    microphone: false,
    speaker: false,
    onMicrophone: noop,
    onSpeaker: noop,
  },
  light: createElement(ConversationUndertone, {
    call: { state: turn.state, trouble: null, microphoneMuted: false },
    spectrum: turn.sound ? spectrum : undefined,
  }),
});

// A Session page on a call that goes round its states by itself, so the light's motion can be watched.
export function ConversationCallRehearsal(): React.JSX.Element {
  const turn = useTurn();

  return (
    <FramedSessionPreview
      state="open"
      {...idleSession}
      composer={{
        ...idleSession.composer,
        placeholder: 'Type, or keep talking',
        conversation: conversationOf(turn),
      }}
    />
  );
}
