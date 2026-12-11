import { describe, expect, it } from 'vitest';
import { sessionTodoPie } from './session-row-todos';

type SessionWork = Parameters<typeof sessionTodoPie>[0];

const noneRunning = { running: 0, total: 0 };

const oneRunning = { running: 1, total: 1 };

function todoPie(
  work: Partial<SessionWork>,
): ReturnType<typeof sessionTodoPie> {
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
      accessibilityLabel: 'Todos: 2 of 5 complete',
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
