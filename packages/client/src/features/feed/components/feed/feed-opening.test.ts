import { beforeEach, describe, expect, it } from 'vitest';
import type { FeedViewItem } from '../../view/feed-view';
import { feedOpening } from './feed-opening';
import { scrollMemory } from './feed-scroll-memory';

const group = (id: string): FeedViewItem => ({
  type: 'group',
  id,
  title: id,
  state: 'settled',
  items: [],
});

const entries = [group('oldest'), group('remembered'), group('newest')];

const sessionId = 'read-before';

const remembered = { key: 'remembered', offset: 40 };

describe('where the Feed opens', () => {
  beforeEach(() => {
    scrollMemory.write(sessionId, null);
  });

  it('opens at its end when the reader left it there', () => {
    expect(feedOpening({ entries, sessionId })).toEqual({
      initialScrollAtEnd: true,
    });
  });

  it('opens on the row the reader left, at the place in the view they left it', () => {
    scrollMemory.write(sessionId, remembered);

    expect(feedOpening({ entries, sessionId })).toEqual({
      initialScrollIndex: { index: 1, viewOffset: -40 },
    });
  });

  it('opens at its end when the remembered row is not among the rows held', () => {
    scrollMemory.write(sessionId, { key: 'paged-out', offset: 40 });

    expect(feedOpening({ entries, sessionId })).toEqual({
      initialScrollAtEnd: true,
    });
  });

  it('opens on its first row when it is read without a Composer', () => {
    scrollMemory.write(sessionId, remembered);

    expect(feedOpening({ entries, sessionId, opensAtStart: true })).toEqual({});
  });
});
