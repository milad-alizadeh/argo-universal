import { describe, expect, it } from 'vitest';
import {
  startConversationWork,
  type ConversationWork,
} from '#mocks/conversation-work';
import { heldSpeechTiming } from './held-speech';
import { relayWords } from './relay-words';

const job = 'Run the tests';

const looking = 'Looking around';

const fixedBug = 'Fixed the bug';

const weatherFile = '~/Sites/london-weather/index.html';

// A result whose middle paragraph is silent analysis, through to the next mark.
const resultWithAnalysis = [
  '[COMPLETE] The page is ready.',
  `[ANALYSIS] The file is at ${weatherFile}.\nThe data comes from Open-Meteo.`,
  '[COMPLETE] Open it to look.',
].join('\n\n');

const spoken = (work: ConversationWork): string[] =>
  work.provider.call.sent.flatMap((message) =>
    message.kind === 'tell' && message.delivery === 'speak'
      ? [message.text]
      : [],
  );

const background = (work: ConversationWork): string[] =>
  work.provider.call.sent.flatMap((message) =>
    message.kind === 'tell' && message.delivery === 'background'
      ? [message.text]
      : [],
  );

const askAndWaitForEnd = async (work: ConversationWork): Promise<void> => {
  await work.start();
  work.provider.call.requestWork('r1', job);
  await expect.poll(work.turnEnds).toHaveLength(2);
};

// What the voice is told waits for the person's silence after they speak (#2811).
const afterSilence = { timeout: heldSpeechTiming.quietMs + 2000 };

describe('what the Agent says goes back to the voice', () => {
  it.each(['[COMPLETE] All green', 'All green'])(
    'sends the answer to a voice Prompt while the voice turn is still open (%s)',
    async (message) => {
      const work = await startConversationWork([
        { prompt: job, messages: [message] },
      ]);

      await work.start();
      work.provider.call.emit({ type: 'speaking', speaking: true });
      work.provider.call.requestWork('r1', job);

      await expect.poll(() => spoken(work)).toContain('All green');
    },
  );

  it('advances an interview on transcribed short answers, even when the voice skips the hand-over', async () => {
    const work = await startConversationWork([
      {
        prompt: job,
        messages: [
          '[COMPLETE] **Is the preview ready?**',
          '[COMPLETE] Take your time.',
        ],
      },
      { prompt: 'Yes', messages: ['[COMPLETE] Should we test it on iPhone?'] },
      { prompt: 'Okay', messages: ['[COMPLETE] Should we include Android?'] },
    ]);

    await askAndWaitForEnd(work);
    const call = work.provider.call;

    call.personSays('Yes', 'yes');
    call.emit({ type: 'person.turn.completed', id: 'yes', text: 'Yes' });
    await expect
      .poll(() => spoken(work), afterSilence)
      .toContain('Should we test it on iPhone?');

    // A late hand-over for "Yes" must leave the new question open and send no duplicate Prompt.
    call.requestWork('late', 'Yes', 'yes');
    call.personSays('Okay', 'okay');
    call.emit({ type: 'person.turn.completed', id: 'okay', text: 'Okay' });
    await expect
      .poll(() => spoken(work), afterSilence)
      .toContain('Should we include Android?');
    expect(work.prompts).toHaveLength(4);
  }, 15_000);

  it('answers the request at once, sends progress as background and the result as speech, and never Tool output', async () => {
    const work = await startConversationWork([
      {
        prompt: job,
        toolOutput: 'SECRET-TOOL-OUTPUT',
        messages: ['[STATUS] Running the suite', '[COMPLETE] All green'],
      },
    ]);

    await askAndWaitForEnd(work);

    expect(work.provider.call.sent[0]).toMatchObject({
      kind: 'reply',
      requestId: 'r1',
    });
    expect(background(work)).toContain('Running the suite');
    expect(spoken(work)).toContain('All green');
    expect(JSON.stringify(work.provider.call.sent)).not.toContain(
      'SECRET-TOOL-OUTPUT',
    );
  });

  /*
   * A long message is handed over once. Handed over as several pieces, Grok voice summed up each piece in its own
   * response, so the person heard the same answer two or more times in a row.
   */
  it('hands the voice the start of a long message once, and says the rest is in the Feed', async () => {
    const words = Array.from({ length: 300 }, (_, index) => `word${index}`);
    const long = words.join(' ');

    const work = await startConversationWork([
      { prompt: job, messages: [`[COMPLETE] ${long}`] },
    ]);

    await askAndWaitForEnd(work);

    const handed = spoken(work).filter((text) => text.startsWith('word'));
    expect(handed).toHaveLength(1);
    const [start = ''] = handed;
    expect(Buffer.byteLength(start)).toBeLessThanOrEqual(1000);
    expect(start).toContain('word0 word1');
    expect(start).toMatch(/ The rest is in the Feed\.$/u);
  });

  it('hands the voice the start of a long progress message once, as background', async () => {
    const long = Array.from({ length: 300 }, (_, i) => `step${i}`).join(' ');

    const work = await startConversationWork([
      { prompt: job, messages: [`[STATUS] ${long}`, '[COMPLETE] Done'] },
    ]);

    await askAndWaitForEnd(work);

    const handed = background(work).filter((text) => text.startsWith('step'));
    expect(handed).toHaveLength(1);
    expect(Buffer.byteLength(handed[0] ?? '')).toBeLessThanOrEqual(1000);
    expect(handed[0]).toMatch(/ The rest is in the Feed\.$/u);
    expect(spoken(work).some((text) => text.startsWith('step'))).toBe(false);
  });

  it('counts an unmarked message as progress until the Turn ends, then speaks the last', async () => {
    const work = await startConversationWork([
      { prompt: job, messages: [looking, fixedBug] },
    ]);

    await askAndWaitForEnd(work);

    expect(background(work)).toEqual(
      expect.arrayContaining([looking, fixedBug]),
    );
    expect(spoken(work)).toContain(fixedBug);
    expect(spoken(work)).not.toContain(looking);
  });

  it('never tells the voice silent analysis', async () => {
    const work = await startConversationWork([
      {
        prompt: job,
        messages: ['[ANALYSIS] The cache is stale', '[COMPLETE] Cleared it'],
      },
    ]);

    await askAndWaitForEnd(work);

    expect(work.provider.call.sent.map(({ text }) => text)).not.toContain(
      'The cache is stale',
    );
    expect(spoken(work)).toContain('Cleared it');
  });

  it.each([
    ['whole', undefined],
    ['in chunks', 7],
  ])(
    'never tells the voice an analysis paragraph inside a result, %s',
    async (_, chunkSize) => {
      const work = await startConversationWork([
        { prompt: job, chunkSize, messages: [resultWithAnalysis] },
      ]);

      await askAndWaitForEnd(work);

      expect(spoken(work)).toEqual(
        expect.arrayContaining(['The page is ready.', 'Open it to look.']),
      );
      expect(JSON.stringify(work.provider.call.sent)).not.toContain(
        weatherFile,
      );
    },
  );

  it('tells the voice when a Turn ends, and when it fails', async () => {
    const work = await startConversationWork([
      { prompt: job, messages: ['[COMPLETE] Done'] },
      { prompt: 'Break it', fails: 'The Agent crashed' },
    ]);

    await askAndWaitForEnd(work);
    expect(background(work)).toContain(relayWords.finished);

    work.provider.call.requestWork('r2', 'Break it');
    await expect
      .poll(() => spoken(work).join('\n'))
      .toContain(relayWords.failed('').trim());
    expect(spoken(work).join('\n')).toContain('The Agent crashed');
  });
});
