import { describe, expect, it } from 'vitest';
import { sessionProgress, sessionTodoPie } from './session-row-todos';

type SessionWork = Parameters<typeof sessionProgress>[0];

const noneRunning = { running: 0, total: 0 };

const oneRunning = { running: 1, total: 1 };

function todosBar(
  work: Partial<SessionWork>,
): ReturnType<typeof sessionProgress> {
  return sessionProgress({
    plan: { done: 2, total: 5 },
    status: 'idle',
    shells: noneRunning,
    subagents: noneRunning,
    ...work,
  });
}

describe('sessionProgress', () => {
  it('keeps an idle Session green while a Background Task runs', () => {
    expect(todosBar({ shells: oneRunning })).toMatchObject({ tone: 'success' });
  });

  it('keeps an idle Session green while an Agent runs', () => {
    expect(todosBar({ subagents: oneRunning })).toMatchObject({
      tone: 'success',
    });
  });

  it('mutes an idle Session with nothing running', () => {
    expect(todosBar({})).toMatchObject({ tone: 'muted' });
  });

  it.each([
    { status: 'failed', tone: 'danger' },
    { status: 'unread', tone: 'info' },
    { status: 'needs_input', tone: 'warning' },
    { status: 'running', tone: 'success' },
  ] as const)(
    'keeps a $status Session $tone while background work runs',
    ({ status, tone }) => {
      expect(
        todosBar({ status, shells: oneRunning, subagents: oneRunning }),
      ).toMatchObject({ tone });
    },
  );

  it('glints the step underway while the Session runs', () => {
    expect(todosBar({ status: 'running' })).toMatchObject({ active: true });
  });

  it('glints while an idle Session still has background work', () => {
    expect(todosBar({ shells: oneRunning })).toMatchObject({ active: true });
  });

  it.each(['needs_input', 'failed', 'idle'] as const)(
    'holds a %s Session still',
    (status) => {
      expect(todosBar({ status })).toMatchObject({ active: false });
    },
  );

  it('reads a last Todo underway as 3 of 4, not a full bar', () => {
    expect(
      todosBar({ plan: { done: 3, inProgress: 1, total: 4 } }),
    ).toMatchObject({
      value: 0.75,
      steps: { done: 3, started: 1, total: 4 },
      accessibilityLabel: 'Todos: 3 of 4 complete, 1 in progress',
    });
  });
});

function todoPie(work: Partial<SessionWork>): ReturnType<typeof sessionTodoPie> {
  return sessionTodoPie({
    plan: { done: 2, total: 5 },
    status: 'idle',
    shells: noneRunning,
    subagents: noneRunning,
    ...work,
  });
}

describe('sessionTodoPie', () => {
  it('fills the share of Todos done', () => {
    expect(todoPie({ status: 'running' })).toMatchObject({
      tone: 'success',
      progress: 0.4,
      pulse: true,
      accessibilityLabel: 'Running, Todos: 2 of 5 complete',
    });
  });

  it('pulses while a Session waits on you', () => {
    expect(todoPie({ status: 'needs_input' })).toMatchObject({
      tone: 'warning',
      pulse: true,
    });
  });

  it('keeps an idle Session green and live while a Background Task runs', () => {
    expect(todoPie({ shells: oneRunning })).toMatchObject({
      tone: 'success',
      pulse: true,
    });
  });

  it('holds a failed Session still', () => {
    expect(todoPie({ status: 'failed' })).toMatchObject({
      tone: 'danger',
      pulse: false,
    });
  });

  it.each([
    { plan: { done: 5, total: 5 } },
    { plan: { done: 0, total: 0 } },
    { plan: undefined },
  ])('gives the dot back once no Todos are left: $plan', ({ plan }) => {
    expect(todoPie({ status: 'running', plan })).toBeUndefined();
  });
});
