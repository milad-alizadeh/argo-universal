import { PlanUpdate } from '@repo/contracts';
import { recordedFeedMocks } from '@repo/mocks/app';
import { describe, expect, it } from 'vitest';
import {
  page,
  rowEvents,
  replay,
  upsert,
  streamed,
  beforeAppend,
  append,
} from '../../../../mocks/feed-state.mocks';
import {
  applySubscriptionEvent,
  emptyFeed,
  keepNewestRows,
  mergeNewestPage,
  mergeOlderPage,
  syncPointOf,
} from './feed-state';

describe.each(recordedFeedMocks)('$agent $recording', (mock) => {
  it('builds the recorded rows from the live stream alone', () => {
    const feed = replay(
      mergeNewestPage(emptyFeed, page([], 0)),
      rowEvents(mock.stream),
    );

    expect(feed.rows).toEqual(mock.rows);
    expect(feed.revision).toBe(mock.snapshot.maxRevision);
  });

  it('pages every older row in before the newest, oldest first', () => {
    let feed = mergeNewestPage(
      emptyFeed,
      page(mock.rows, mock.snapshot.maxRevision, { limit: 1 }),
    );

    while (feed.hasOlder && feed.startCursor !== null)
      feed = mergeOlderPage(
        feed,
        page(mock.rows, mock.snapshot.maxRevision, {
          before: feed.startCursor,
          limit: 1,
        }),
      );
    expect(feed.rows).toEqual(mock.rows);
    expect(feed.hasOlder).toBe(false);
  });

  it('keeps the same rows when a held row arrives again at its revision', () => {
    const [row] = mock.rows;

    if (!row) throw new Error('Recorded Feed needs a row');

    const feed = mergeNewestPage(
      emptyFeed,
      page(mock.rows, mock.snapshot.maxRevision),
    );

    const replayed = applySubscriptionEvent(feed, {
      type: upsert,
      rev: row.revision,
      row,
    });

    expect(replayed.feed.rows).toBe(feed.rows);
  });

  it('resumes live changes from the epoch and newest revision it holds', () => {
    const newest = mock.rows.at(-1);

    if (!newest) throw new Error('Recorded Feed needs a row');
    const revision = mock.snapshot.maxRevision + 1;

    const feed = applySubscriptionEvent(
      mergeNewestPage(emptyFeed, {
        ...page(mock.rows, mock.snapshot.maxRevision),
        epoch: 3,
      }),
      { type: upsert, rev: revision, row: { ...newest, revision } },
    ).feed;

    expect(syncPointOf(feed)).toEqual({ epoch: 3, revision });
  });
});

describe('syncPointOf', () => {
  it('has no sync point before the first page', () => {
    expect(syncPointOf(emptyFeed)).toBeNull();
  });
});

describe('applySubscriptionEvent', () => {
  it('asks for the whole row when an append does not start where its text ends', () => {
    const result = applySubscriptionEvent(beforeAppend, {
      ...append,
      off: append.off + 1,
    });

    expect(result.missingRowId).toBe(append.id);
    expect(result.feed.rows).toBe(beforeAppend.rows);
  });

  it('asks for the whole row when an append or a patch names a row it lacks', () => {
    expect(
      applySubscriptionEvent(beforeAppend, { ...append, id: 'missing' })
        .missingRowId,
    ).toBe('missing');
    expect(
      applySubscriptionEvent(beforeAppend, {
        type: 'row.patch',
        rev: append.rev,
        id: 'missing',
        set: { state: 'settled' },
      }).missingRowId,
    ).toBe('missing');
  });

  it('keeps a newer row when an older revision of it arrives', () => {
    const [row] = streamed.rows;

    if (!row) throw new Error('No row');
    const feed = mergeNewestPage(emptyFeed, page(streamed.rows, 9));

    const stale = applySubscriptionEvent(feed, {
      type: upsert,
      rev: row.revision - 1,
      row: { ...row, revision: row.revision - 1, state: 'open' },
    });

    expect(stale.feed.rows[0]).toBe(row);
  });

  it('leaves a row older than the paged window to paging', () => {
    const feed = mergeNewestPage(
      emptyFeed,
      page(streamed.rows, streamed.snapshot.maxRevision, { limit: 1 }),
    );

    const [oldest] = streamed.rows;

    if (!oldest) throw new Error('No row');

    const result = applySubscriptionEvent(feed, {
      type: upsert,
      rev: streamed.snapshot.maxRevision + 1,
      row: { ...oldest, revision: streamed.snapshot.maxRevision + 1 },
    });

    expect(result.feed.rows).toEqual(feed.rows);
    expect(result.feed.revision).toBe(streamed.snapshot.maxRevision + 1);
  });

  it('holds the tail a subscription opens with as the newest window', () => {
    const tail = page(streamed.rows, streamed.snapshot.maxRevision, {
      limit: 2,
    });

    const result = applySubscriptionEvent(emptyFeed, {
      type: 'tail',
      page: tail,
    });

    expect(result.feed).toEqual(mergeNewestPage(emptyFeed, tail));
    expect(syncPointOf(result.feed)).toEqual({
      epoch: tail.epoch,
      revision: tail.maxRevision,
    });
  });

  it('drops every row on a reset and waits for a new tail', () => {
    const result = applySubscriptionEvent(
      mergeNewestPage(emptyFeed, page(streamed.rows, 9)),
      { type: 'reset', epoch: 1 },
    );

    expect(result.feed).toEqual({ ...emptyFeed, epoch: 1 });
    expect(result.reset).toBe(true);
  });
});

describe('keepNewestRows', () => {
  it('holds the Plan of the rows it drops', () => {
    const planRow = PlanUpdate.parse({
      sessionId: streamed.rows[0]?.sessionId,
      turnId: streamed.rows[0]?.turnId,
      state: 'settled',
      sessionUpdate: 'plan_update',
      id: 'plan',
      position: 0,
      revision: 1,
      plan: { type: 'items', planId: 'plan', entries: [] },
    });

    const feed = mergeNewestPage(
      emptyFeed,
      page([planRow, ...streamed.rows], streamed.snapshot.maxRevision),
    );

    const kept = keepNewestRows(feed, 1);

    expect(kept.rows).toHaveLength(1);
    expect(kept.plan).toEqual(planRow);
  });
});
