import type { SlotItems } from '@repo/contracts/plugins/wire';
import { QueryObserver } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '../../../../mocks/query-client';
import {
  keepRowAnswers,
  rowAnswerQuery,
  type RowAnswer,
  type RowContext,
} from './session-row-cache';

const serverId = 'primary';

const otherId = 'other';

const context = (sessionId: string, projectId = 'argo'): RowContext => ({
  sessionId,
  projectId,
});

const answer = (text: string): SlotItems[string] => ({
  items: [{ pluginId: 'issues', item: { text } }],
  overflow: [],
});

describe('the answers a Sessions list keeps', () => {
  it('keeps a Session’s answer once its row leaves the window, and clears one the Plugins stopped answering for', () => {
    const cache = createQueryClient(serverId);
    const a = context('a');
    const b = context('b');
    const c = context('c');

    keepRowAnswers({ client: cache, serverId }, [a, b], {
      a: answer('Issue 1'),
      b: answer('Issue 2'),
    });
    keepRowAnswers({ client: cache, serverId }, [b, c], {
      c: answer('Issue 3'),
    });

    expect(cache.getQueryData(rowAnswerQuery(serverId, a).queryKey)).toEqual(
      answer('Issue 1'),
    );
    expect(cache.getQueryData(rowAnswerQuery(serverId, b).queryKey)).toBeNull();
    expect(cache.getQueryData(rowAnswerQuery(serverId, c).queryKey)).toEqual(
      answer('Issue 3'),
    );
  });

  it('redraws only the rows whose answers changed', () => {
    const cache = createQueryClient(serverId);
    const a = context('a');
    const b = context('b');

    const draw = vi.fn<(data: RowAnswer) => { text: string }>((data) => ({
      text: JSON.stringify(data),
    }));

    keepRowAnswers({ client: cache, serverId }, [a, b], {
      a: answer('1'),
      b: answer('2'),
    });

    const rowA = new QueryObserver(cache, {
      ...rowAnswerQuery(serverId, a),
      select: draw,
    });

    const rowB = new QueryObserver(cache, {
      ...rowAnswerQuery(serverId, b),
      select: draw,
    });

    const stopA = rowA.subscribe(() => {});
    const stopB = rowB.subscribe(() => {});

    const before = rowA.getCurrentResult().data;

    try {
      keepRowAnswers({ client: cache, serverId }, [a, b], {
        a: answer('1'),
        b: answer('3'),
      });

      expect(rowA.getCurrentResult().data).toBe(before);
      expect(rowB.getCurrentResult().data).toEqual({
        text: JSON.stringify(answer('3')),
      });
      expect(draw).toHaveBeenCalledTimes(3);
    } finally {
      stopA();
      stopB();
    }
  });

  it('keeps matching Session ids separate across Projects and Servers', () => {
    const primary = createQueryClient(serverId);
    const here = context('a');
    const there = context('a', 'other-project');

    keepRowAnswers({ client: primary, serverId }, [here], {
      a: answer('Primary Server'),
    });
    keepRowAnswers({ client: primary, serverId }, [there], {
      a: answer('Other Project'),
    });
    keepRowAnswers({ client: primary, serverId: otherId }, [here], {
      a: answer('Other Server'),
    });

    expect(
      primary.getQueryData(rowAnswerQuery(serverId, here).queryKey),
    ).toEqual(answer('Primary Server'));
    expect(
      primary.getQueryData(rowAnswerQuery(serverId, there).queryKey),
    ).toEqual(answer('Other Project'));
    expect(
      primary.getQueryData(rowAnswerQuery(otherId, here).queryKey),
    ).toEqual(answer('Other Server'));
  });

  it('releases a row answer after it stops being observed', () => {
    vi.useFakeTimers();

    try {
      const cache = createQueryClient(serverId);
      const row = context('a');
      const options = rowAnswerQuery(serverId, row);
      const observer = new QueryObserver(cache, options);
      const stop = observer.subscribe(() => {});
      const fiveMinutes = 5 * 60_000;

      keepRowAnswers({ client: cache, serverId }, [row], {
        a: answer('Issue 1'),
      });
      vi.advanceTimersByTime(fiveMinutes);
      expect(cache.getQueryData(options.queryKey)).toEqual(answer('Issue 1'));

      stop();
      vi.advanceTimersByTime(fiveMinutes);
      expect(cache.getQueryData(options.queryKey)).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });
});
