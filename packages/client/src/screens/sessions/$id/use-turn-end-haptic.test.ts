import type { Notice, StopReason } from '@repo/contracts';
import { describe, expect, it } from 'vitest';
import type { FeedViewItem } from '#features/feed';
import {
  type EndingRead,
  type EndingWatch,
  readEnding,
} from './use-turn-end-haptic';

const row = (id: string, position: number): Notice => ({
  id,
  sessionId: 'session-1',
  turnId: `turn-${id}`,
  position,
  revision: 1,
  state: 'settled',
  sessionUpdate: 'notice',
  severity: 'info',
  title: 'Turn ended',
});

// An ending named by its letter, which also places it in the Feed: `a` comes first.
const ending = (
  id: string,
  stopReason: StopReason = 'end_turn',
): FeedViewItem => ({
  type: 'turn_end',
  row: row(id, id.charCodeAt(0) * 10),
  end: { stopReason, error: null, durationMs: 10 },
});

const watching: EndingWatch = {
  sessionId: 'session-1',
  shown: true,
  running: true,
};

const idle: EndingWatch = { ...watching, running: false };

function feel(steps: [EndingWatch, FeedViewItem[]][]): EndingRead['moment'][] {
  let seen: EndingRead['seen'] | null = null;

  return steps.map(([watch, items]) => {
    const read = readEnding(seen, watch, items);
    seen = read.seen;

    return read.moment;
  });
}

describe('Turn ending haptic', () => {
  it('plays once as a watched Turn ends', () => {
    const before = [ending('a')];
    const after = [ending('a'), ending('b')];

    expect(
      feel([
        [watching, before],
        [idle, after],
        [idle, after],
      ]),
    ).toEqual([undefined, 'done', undefined]);
  });

  it.each<[StopReason, EndingRead['moment']]>([
    ['end_turn', 'done'],
    ['error', 'failed'],
    ['auth_required', 'failed'],
    ['max_tokens', 'cut-short'],
    ['max_turn_requests', 'cut-short'],
    ['refusal', 'cut-short'],
    ['cancelled', undefined],
  ])('plays a Turn that ended with %s as %s', (reason, moment) => {
    expect(
      feel([
        [watching, []],
        [idle, [ending('a', reason)]],
      ]),
    ).toEqual([undefined, moment]);
  });

  it('plays nothing for the endings a Feed opens with', () => {
    expect(feel([[idle, [ending('a')]]])).toEqual([undefined]);
  });

  it('plays nothing for an older page of endings', () => {
    const latest = [ending('c')];

    expect(
      feel([
        [watching, latest],
        [watching, [ending('a'), ending('b'), ...latest]],
      ]),
    ).toEqual([undefined, undefined]);
  });

  it('plays nothing for a Turn the person never watched run', () => {
    expect(
      feel([
        [idle, []],
        [idle, [ending('a')]],
      ]),
    ).toEqual([undefined, undefined]);
  });

  it('plays nothing for a Turn that ended while the page was hidden', () => {
    const hidden = { ...watching, shown: false };

    expect(
      feel([
        [watching, []],
        [hidden, []],
        [hidden, [ending('a')]],
        [idle, [ending('a')]],
      ]),
    ).toEqual([undefined, undefined, undefined, undefined]);
  });

  it('plays a Turn still running when the App comes back', () => {
    const away = { ...watching, shown: false };

    expect(
      feel([
        [watching, []],
        [away, []],
        [watching, []],
        [idle, [ending('a')]],
      ]),
    ).toEqual([undefined, undefined, undefined, 'done']);
  });

  it('plays nothing for an older page that brings the first ending in', () => {
    const work: FeedViewItem = {
      type: 'row',
      row: { ...row('z', 2000), sessionUpdate: 'notice' },
    };

    expect(
      feel([
        [watching, [work]],
        [watching, [ending('a'), work]],
      ]),
    ).toEqual([undefined, undefined]);
  });

  it('starts again for another Session', () => {
    expect(
      feel([
        [watching, []],
        [{ ...idle, sessionId: 'session-2' }, [ending('a')]],
      ]),
    ).toEqual([undefined, undefined]);
  });

  it('plays each of two watched Turns', () => {
    expect(
      feel([
        [watching, []],
        [watching, [ending('a')]],
        [idle, [ending('a'), ending('b')]],
      ]),
    ).toEqual([undefined, 'done', 'done']);
  });
});
