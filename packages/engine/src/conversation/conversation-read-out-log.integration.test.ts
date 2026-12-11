import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { callAnswering, untilHandedOver } from '#mocks/conversation-feed-rows';

/*
 * The Server's log of a read-out: what the voice was handed to say aloud, and whether it began saying it before the
 * person spoke again. A voice that stays silent after a hand-over leaves this trace and nothing else.
 */

const answer = 'It is Thursday.';

const request = 'what day is it';

const conversationLog = (home: string): string => {
  const path = join(home, 'logs', 'conversation.log');

  return existsSync(path) ? readFileSync(path, 'utf8') : '';
};

describe('the Server’s log of a read-out', () => {
  it('notes the hand-over and how long the voice took to begin reading it out', async () => {
    const work = await callAnswering('what day', answer);

    await untilHandedOver(work, request, answer);
    work.provider.call.voiceSays("It's Thursday.", 'v-readout');

    await expect
      .poll(() => conversationLog(work.host.home))
      .toMatch(/the voice began the read-out \d+ ms after the hand-over/);
    expect(conversationLog(work.host.home)).toMatch(
      new RegExp(
        `handed the voice a result to speak: ${Buffer.byteLength(answer)} bytes`,
      ),
    );
  });

  it('notes a person who spoke before the voice began reading out', async () => {
    const work = await callAnswering('what day', answer);

    await untilHandedOver(work, request, answer);
    work.provider.call.personSays('Hello?', 'p2');

    await expect
      .poll(() => conversationLog(work.host.home))
      .toMatch(
        /the person spoke \d+ ms after a hand-over the voice had not begun reading out/,
      );
  });
});
