import { describe, expect, it } from 'vitest';
import {
  personTurnDone,
  personTurnId,
  personTurnOpens,
  voiceTurnDone,
  voiceTurnOpens,
} from '#mocks/gpt-live-frames';
import { LinkReader } from './link-events';

describe('the voice speaking, as the control link reports it', () => {
  it('starts when the assistant turn is created and stops when it is done', () => {
    const reader = new LinkReader();

    expect(reader.read(voiceTurnOpens)).toContainEqual({
      type: 'speaking',
      speaking: true,
    });
    const completed = reader.read(voiceTurnDone);
    expect(completed).toContainEqual({
      type: 'speaking',
      speaking: false,
    });
    expect(completed).toContainEqual({
      type: 'voice.turn.completed',
      id: 'turn_ElnYpcwGda0vchfrIUvO2',
    });
  });

  it('is not reported for the person’s turns', () => {
    const reader = new LinkReader();

    expect(reader.read(personTurnOpens)).not.toContainEqual(
      expect.objectContaining({ type: 'speaking' }),
    );
    expect(reader.read(personTurnDone)).not.toContainEqual(
      expect.objectContaining({ type: 'speaking' }),
    );
  });

  it('ends the voice turn when the person interrupts before turn.done', () => {
    const reader = new LinkReader();
    reader.read(voiceTurnOpens);

    expect(reader.read(personTurnOpens)).toContainEqual({
      type: 'speaking',
      speaking: false,
      interrupted: true,
    });
    expect(reader.read(voiceTurnDone)).not.toContainEqual(
      expect.objectContaining({ type: 'voice.turn.completed' }),
    );
  });
});

it('keeps the newer turn open when an older turn finishes late', () => {
  const reader = new LinkReader();
  const newer = voiceTurnOpens.replace('turn_ElnYpcwGda0vchfrIUvO2', 'newer');
  reader.read(voiceTurnOpens);
  reader.read(newer);
  expect(reader.read(voiceTurnDone)).not.toContainEqual({
    type: 'speaking',
    speaking: false,
  });
  reader.read(
    '{"type":"turn.delta","turn_id":"newer","delta":", still here."}',
  );

  expect(reader.closing()).toEqual([
    {
      type: 'voice.transcript',
      id: 'newer',
      text: 'Okay, still here.',
      final: true,
    },
  ]);
});

it('stops reporting person speech when the voice starts before the person’s final transcript', () => {
  const reader = new LinkReader();
  const personSpeech = 'person.speaking';

  expect(reader.read(personTurnOpens)).toContainEqual({
    type: personSpeech,
    speaking: true,
  });
  expect(reader.read(voiceTurnOpens)).toContainEqual({
    type: personSpeech,
    speaking: false,
  });

  const newer = personTurnOpens.replace(personTurnId, 'newer');
  reader.read(newer);

  expect(reader.read(personTurnDone)).not.toContainEqual({
    type: personSpeech,
    speaking: false,
  });
});
