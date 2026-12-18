import { describe, expect, it } from 'vitest';
import {
  callAnswering,
  messageRows,
  rowsDrawn,
  untilHandedOver,
} from '#mocks/conversation-feed-rows';

/*
 * The voice reading out an Agent's result (ADR-0064): from the hand-over until the person speaks again, what the voice
 * says is neither stored nor drawn as live words — whether verbatim or paraphrased.
 */

const answer = 'It is Thursday.';

const request = 'what day is it';

const voiceTranscript = 'voice.transcript' as const;

describe('the voice reading out an Agent result', () => {
  it('is never drawn as live words, even when paraphrased', async () => {
    const work = await callAnswering('what day', answer);
    const { call } = work.provider;

    call.voiceSays("Sure, I'll take a look.", 'v-filler');
    await untilHandedOver(work, request, answer);
    call.emit({
      type: voiceTranscript,
      id: 'v-readout',
      text: 'So it is Thursday, November 19th',
      final: false,
    });
    // The person starts to speak after it; only the person's words are live.
    call.emit({
      type: 'person.transcript',
      id: 'p2',
      text: 'Thanks',
      final: false,
    });
    await expect
      .poll(
        async () =>
          (await work.host.caller.conversation.status()).partials.length,
      )
      .toBeGreaterThan(0);

    const { partials } = await work.host.caller.conversation.status();

    expect(partials.map(({ speaker }) => speaker)).toEqual(['person']);
  });

  it('is not stored as a voice row, while the reply after the person speaks again is', async () => {
    const work = await callAnswering('what day', answer);
    const { call } = work.provider;

    call.personSays('What day is it?', 'p1');
    await untilHandedOver(work, request, answer);
    call.voiceSays("So it's Thursday.", 'v-readout');
    call.personSays('Thanks.', 'p2');
    call.voiceSays("You're welcome.", 'v2');
    await rowsDrawn(work, 4);

    expect(await messageRows(work)).toEqual([
      'person_transcript: What day is it?',
      `agent_message: ${answer}`,
      'person_transcript: Thanks.',
      "voice_transcript: You're welcome.",
    ]);
  });

  it('drops a verbatim read-out and keeps its partial off the Feed', async () => {
    const work = await callAnswering('what day', answer);
    const { call } = work.provider;

    await untilHandedOver(work, request, answer);
    call.emit({
      type: voiceTranscript,
      id: 'v-readout',
      text: answer,
      final: false,
    });
    call.voiceSays(answer, 'v-readout');
    call.personSays('Got it.', 'p2');
    await rowsDrawn(work, 2);

    expect(await messageRows(work)).toEqual([
      `agent_message: ${answer}`,
      'person_transcript: Got it.',
    ]);
    expect(
      (await work.host.caller.conversation.status()).partials.filter(
        (partial) => partial.speaker === 'voice',
      ),
    ).toEqual([]);
  });

  it('does not store a read-out cut short by hanging up', async () => {
    const work = await callAnswering('what day', answer);
    const { call } = work.provider;

    call.personSays('What day is it?', 'p1');
    await untilHandedOver(work, request, answer);
    call.emit({
      type: voiceTranscript,
      id: 'v-readout',
      text: 'So it is',
      final: false,
    });
    call.wordsAtEnd.push({
      type: voiceTranscript,
      id: 'v-readout',
      text: 'So it is Thursday...',
      final: true,
    });
    await work.host.caller.conversation.end({ sessionId: work.sessionId });
    await rowsDrawn(work, 2);

    expect(await messageRows(work)).toEqual([
      'person_transcript: What day is it?',
      `agent_message: ${answer}`,
    ]);
  });

  it('keeps the voice turn already under way at the hand-over', async () => {
    const work = await callAnswering('what day', answer);
    const { call } = work.provider;

    call.emit({
      type: voiceTranscript,
      id: 'v-filler',
      text: 'Sure,',
      final: false,
    });
    await untilHandedOver(work, request, answer);
    call.voiceSays("Sure, I'll take a look.", 'v-filler');
    await rowsDrawn(work, 2);

    expect(await messageRows(work)).toEqual([
      `agent_message: ${answer}`,
      "voice_transcript: Sure, I'll take a look.",
    ]);
  });
});
