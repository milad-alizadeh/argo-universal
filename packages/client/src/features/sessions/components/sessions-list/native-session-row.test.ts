import { sessionRows } from '@repo/mocks/app';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nativeSessionRow } from './native-session-row';

describe('nativeSessionRow', () => {
  beforeEach(() => {
    vi.spyOn(Date, 'now').mockReturnValue(sessionRows.idle.activityAt);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('uses a pulsing Todo pie for an idle Session with a running Agent', () => {
    const row = nativeSessionRow({
      ...sessionRows.idle,
      plan: { done: 2, total: 5 },
      subagents: { running: 1, total: 1 },
    });

    expect(row.status).toEqual({
      tone: 'success',
      label: 'Idle',
      pie: {
        progress: 0.4,
        pulse: true,
        label: 'Todos: 2 of 5 complete',
      },
    });
  });

  it('draws the regular status when every Todo is complete', () => {
    const row = nativeSessionRow({
      ...sessionRows.running,
      plan: { done: 5, total: 5 },
    });

    expect(row.status).toEqual({ tone: 'success', label: 'Running' });
  });
});
