import type { UsageLimit } from '@repo/contracts';
import { expect, it } from 'vitest';
import {
  agentStanding,
  handoffHandover,
  initialHandoffAgent,
  type AgentStanding,
  type HandoffAgent,
} from './handoff-agents';

const now = new Date('2026-11-18T10:00:00.000Z');

const minutesFromNow = (minutes: number): string =>
  new Date(now.getTime() + minutes * 60_000).toISOString();

const limit = (overrides: Partial<UsageLimit>): UsageLimit => ({
  id: 'five_hour',
  label: '5-hour limit',
  window: 'five_hour',
  capacity: 'available',
  measure: { kind: 'fraction', used: 0.18 },
  resetsAt: minutesFromNow(134),
  observed: 'snapshot',
  observedAt: now.toISOString(),
  ...overrides,
});

const fresh: AgentStanding = { exhausted: false };

const spent: AgentStanding = { exhausted: true };

const agent = (
  id: string,
  standing: AgentStanding,
  current = false,
): HandoffAgent => ({ id, name: id, standing, current });

it('reads the most used limit of an Agent with credit', () => {
  expect(agentStanding([limit({})], now)).toEqual({
    exhausted: false,
    usedPercent: 18,
    resets: 'Resets in 2h 14m',
  });
});

it('reads a spent limit as exhausted, with its name and reset', () => {
  const weekly = limit({ id: 'week', label: 'Weekly limit', window: 'week' });
  const fiveHour = limit({ capacity: 'exhausted', measure: { kind: 'none' } });

  expect(agentStanding([weekly, fiveHour], now)).toEqual({
    exhausted: true,
    usedPercent: 100,
    limitLabel: '5-hour limit',
    resets: 'Resets in 2h 14m',
  });
});

it('reads a spent limit whose reset has passed as credit again', () => {
  const passed = limit({ capacity: 'exhausted', resetsAt: minutesFromNow(-1) });

  expect(agentStanding([passed], now).exhausted).toBe(false);
});

it('reads an Agent that reported nothing as having credit, its usage unknown', () => {
  expect(agentStanding([], now)).toEqual({ exhausted: false });
});

it('hands over a summary while the Session’s Agent can run a Turn', () => {
  expect(handoffHandover(fresh)).toBe('summary');
});

it('hands over a transcript of the whole Session once its Agent’s limit is spent', () => {
  expect(handoffHandover(spent)).toBe('transcript');
});

it('opens on the first other Agent with credit', () => {
  const agents = [
    agent('own', spent, true),
    agent('spare', spent),
    agent('other', fresh),
  ];

  expect(initialHandoffAgent(agents)).toBe('other');
});

it('opens on the Agent asked for when it has credit', () => {
  const agents = [agent('own', fresh, true), agent('other', fresh)];

  expect(initialHandoffAgent(agents, 'own')).toBe('own');
});

it('opens on no Agent when the one asked for is out of credit and none other has any', () => {
  expect(initialHandoffAgent([agent('other', spent)], 'other')).toBeUndefined();
});

it('opens on the Session’s own Agent when it is the only one with credit', () => {
  expect(initialHandoffAgent([agent('own', fresh, true)])).toBe('own');
});
