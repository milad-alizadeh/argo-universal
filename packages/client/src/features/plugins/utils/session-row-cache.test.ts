import type { SlotItems } from '@repo/contracts/plugins/wire';
import { QueryObserver } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '../../../query-cache';
import {
  keepRowAnswers,
  rowAnswerQuery,
  type RowAnswer,
  type RowContext,
} from './session-row-cache';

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
    const cache = createQueryClient();
    const a = context('a');
    const b = context('b');
    const c = context('c');

    keepRowAnswers(cache, [a, b], {
      a: answer('Issue 1'),
      b: answer('Issue 2'),
    });
    keepRowAnswers(cache, [b, c], { c: answer('Issue 3') });

    expect(cache.getQueryData(rowAnswerQuery(a).queryKey)).toEqual(
      answer('Issue 1'),
    );
    expect(cache.getQueryData(rowAnswerQuery(b).queryKey)).toBeNull();
    expect(cache.getQueryData(rowAnswerQuery(c).queryKey)).toEqual(
      answer('Issue 3'),
    );
  });

  it('redraws only the rows whose answers changed', () => {
    const cache = createQueryClient();
    const a = context('a');
    const b = context('b');

    const draw = vi.fn<(data: RowAnswer) => { text: string }>((data) => ({
      text: JSON.stringify(data),
    }));

    keepRowAnswers(cache, [a, b], { a: answer('1'), b: answer('2') });

    const rowA = new QueryObserver(cache, {
      ...rowAnswerQuery(a),
      select: draw,
    });

    const rowB = new QueryObserver(cache, {
      ...rowAnswerQuery(b),
      select: draw,
    });

    const stopA = rowA.subscribe(() => {});
    const stopB = rowB.subscribe(() => {});

    const before = rowA.getCurrentResult().data;

    try {
      keepRowAnswers(cache, [a, b], { a: answer('1'), b: answer('3') });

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
    const primary = createQueryClient();
    const other = createQueryClient();
    const here = context('a');
    const there = context('a', 'other-project');

    keepRowAnswers(primary, [here], { a: answer('Primary Server') });
    keepRowAnswers(primary, [there], { a: answer('Other Project') });
    keepRowAnswers(other, [here], { a: answer('Other Server') });

    expect(primary.getQueryData(rowAnswerQuery(here).queryKey)).toEqual(
      answer('Primary Server'),
    );
    expect(primary.getQueryData(rowAnswerQuery(there).queryKey)).toEqual(
      answer('Other Project'),
    );
    expect(other.getQueryData(rowAnswerQuery(here).queryKey)).toEqual(
      answer('Other Server'),
    );
  });

  it('releases a row answer after it stops being observed', () => {
    vi.useFakeTimers();

    try {
      const cache = createQueryClient();
      const row = context('a');
      const options = rowAnswerQuery(row);
      const observer = new QueryObserver(cache, options);
      const stop = observer.subscribe(() => {});
      const fiveMinutes = 5 * 60_000;

      keepRowAnswers(cache, [row], { a: answer('Issue 1') });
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
