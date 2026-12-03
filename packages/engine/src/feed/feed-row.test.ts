import type { ImageContent, UserMessage } from '@repo/contracts';
import { describe, expect, it } from 'vitest';
import { storedMessage } from '#mocks/feed';
import {
  hydrateStoredFeedRow,
  newestRows,
  promptBlobIds,
  toFeedRowWrite,
} from './feed-row';
import { readStoredFeedRow } from './merged-rows';

const message = storedMessage(0);

const image = (blobId: string): ImageContent => ({
  type: 'image',
  mimeType: 'image/png',
  blob: { blobId, mime: 'image/png', bytes: 3 },
});

describe('hydrateStoredFeedRow', (): void => {
  it('reads back the row toFeedRowWrite stores', (): void => {
    const row = toFeedRowWrite(message);
    expect(
      hydrateStoredFeedRow('session-1', {
        ...row,
        payload: JSON.stringify(row.payload),
      }),
    ).toEqual(message);
  });

  it('rejects a row from another payload version', (): void => {
    expect((): ReturnType<typeof hydrateStoredFeedRow> =>
      hydrateStoredFeedRow('session-1', {
        ...toFeedRowWrite(message),
        payloadVersion: 2,
      }),
    ).toThrow('row message-0#0 has payload version 2, not 1');
  });

  it('rejects a payload that carries an envelope field', (): void => {
    const row = toFeedRowWrite(message);
    const payload = row.payload;

    if (!payload || typeof payload !== 'object')
      throw new Error('Message payload is not an object');
    expect((): ReturnType<typeof hydrateStoredFeedRow> =>
      hydrateStoredFeedRow('session-1', {
        ...row,
        payload: JSON.stringify({ ...payload, position: 9 }),
      }),
    ).toThrow('row message-0#0 has position in its payload');
  });

  it('keeps the Conversation mark the Feed restores, while a read drops it', (): void => {
    const marked = {
      ...message,
      state: 'open' as const,
      content: [{ type: 'text' as const, text: '[COMPLETE] Done' }],
    };

    const row = toFeedRowWrite(marked);
    const stored = { ...row, payload: JSON.stringify(row.payload) };

    expect(hydrateStoredFeedRow('session-1', stored)).toEqual(marked);
    expect(readStoredFeedRow('session-1', stored)).toEqual({
      ...marked,
      content: [{ type: 'text', text: 'Done' }],
    });
  });
});

describe('promptBlobIds', (): void => {
  it('lists each blob a prompt shows once and skips other rows', (): void => {
    const prompt = (id: string, blobIds: string[]): UserMessage => ({
      ...message,
      id,
      sessionUpdate: 'user_message' as const,
      _meta: undefined,
      content: [{ type: 'text' as const, text: 'Look' }, ...blobIds.map(image)],
    });

    expect(
      promptBlobIds([
        prompt('prompt-1', ['image-1', 'image-2']),
        prompt('prompt-2', ['image-1']),
        { ...message, content: [image('reply-image')] },
      ]),
    ).toEqual(['image-1', 'image-2']);
  });
});

it.each([
  {
    rule: 'keeps a higher revision over a later stale row',
    rows: [
      {
        ...message,
        revision: 3,
        content: [{ type: 'text' as const, text: 'Newer' }],
      },
      { ...message, revision: 1 },
    ],
    text: 'Newer',
    revision: 3,
  },
  {
    rule: 'later input wins when revisions tie',
    rows: [
      message,
      { ...message, content: [{ type: 'text' as const, text: 'In memory' }] },
    ],
    text: 'In memory',
    revision: 1,
  },
])('$rule', ({ rows, text, revision }): void => {
  const original = structuredClone(rows);
  expect([...newestRows(rows).values()]).toEqual([
    {
      ...message,
      revision,
      content: [{ type: 'text', text }],
    },
  ]);
  expect(rows).toEqual(original);
});
