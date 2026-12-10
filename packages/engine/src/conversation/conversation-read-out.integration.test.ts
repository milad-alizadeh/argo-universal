import { describe, expect, it } from 'vitest';
import {
  callAnswering,
  messageRows,
  rowsDrawn,
  untilHandedOver,
} from '#mocks/conversation-feed-rows';

/*
 * The voice reading out an Agent's result (ADR-0064, proposed amendment): from the hand-over until the person speaks
 * again, what the voice says is stored and drawn like any other voice words.
 */

const answer = 'It is Thursday.';

const request = 'what day is it';

const voiceTranscript = 'voice.transcript' as const;

describe('the voice reading out an Agent result', () => {
  it('is drawn as live words', async () => {
    const work = await callAnswering('what day', answer);
    const { call } = work.provider;

    call.voiceSays("Sure, I'll take a look.", 'v-filler');
    await untilHandedOver(work, request, answer);
    call.emit({
      type: voiceTranscript,
      id: 'v-readout',
      text: 'It is Thursday, November 19th',
      final: false,
    });
    // The person starts to speak after it; both are being said, so both are live.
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

    expect(partials.map(({ speaker }) => speaker)).toEqual(['person', 'voice']);
  });

  it('is stored as a voice row, and so is the reply after the person speaks again', async () => {
    const work = await callAnswering('what day', answer);
    const { call } = work.provider;

    call.personSays('What day is it?', 'p1');
    await untilHandedOver(work, request, answer);
    call.voiceSays("It's Thursday.", 'v-readout');
    call.personSays('Thanks.', 'p2');
    call.voiceSays("You're welcome.", 'v2');
    await rowsDrawn(work, 5);

    expect(await messageRows(work)).toEqual([
      'person_transcript: What day is it?',
      `agent_message: ${answer}`,
      "voice_transcript: It's Thursday.",
      'person_transcript: Thanks.',
      "voice_transcript: You're welcome.",
    ]);
  });

  it('stores a verbatim read-out and keeps its partial off the Feed', async () => {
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
    await rowsDrawn(work, 2);

    expect(await messageRows(work)).toEqual([
      `agent_message: ${answer}`,
      `voice_transcript: ${answer}`,
    ]);
    expect(
      (await work.host.caller.conversation.status()).partials.filter(
        (partial) => partial.speaker === 'voice',
      ),
    ).toEqual([]);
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
