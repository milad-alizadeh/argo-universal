import { expect, it } from 'vitest';
import { relayWords } from './relay-words';
import { StartedAsks, type StartedAsk } from './started-asks';

const deploy = (sessionId: string, requestId: string): StartedAsk => ({
  sessionId,
  requestId,
  title: 'Lights',
  request: 'permission',
  what: 'Run npm run deploy',
  accepts: true,
  choices: [],
});

const question = (sessionId: string, requestId: string): StartedAsk => ({
  sessionId,
  requestId,
  title: 'Lights',
  request: 'elicitation',
  what: 'Which lights?',
  accepts: false,
  choices: [],
});

type Clocked = { asks: StartedAsks; at: { now: number } };

function asksAt(): Clocked {
  const at = { now: 0 };

  return { asks: new StartedAsks(() => at.now), at };
}

it('asks about the first request and queues the next', () => {
  const { asks } = asksAt();
  const first = asks.arrive(deploy('child-1', 'p1'), false);
  const second = asks.arrive(deploy('child-2', 'p2'), false);

  expect(first).toEqual({
    text: relayWords.startedAnswer(deploy('child-1', 'p1')),
    opens: true,
  });
  expect(second).toEqual({
    text: relayWords.startedAlsoWaiting(deploy('child-2', 'p2')),
    opens: false,
  });
  expect(asks.announced?.requestId).toBe('p1');
  expect(asks.isWaiting('child-1', 'p1')).toBe(true);
});

it('does not replace a request that is already open', () => {
  const { asks } = asksAt();

  asks.arrive(deploy('child-1', 'p1'), false);
  asks.arrive(deploy('child-2', 'p2'), false);

  expect(asks.promote()).toBeNull();
  expect(asks.announced?.requestId).toBe('p1');
});

it('asks about the queued request once the open one settles', () => {
  const { asks } = asksAt();

  asks.arrive(deploy('child-1', 'p1'), false);
  asks.arrive(deploy('child-2', 'p2'), false);
  const next = asks.settled('child-1', 'p1');

  expect(next).toEqual({
    text: relayWords.startedAnswer(deploy('child-2', 'p2')),
    opens: true,
  });
  expect(asks.isWaiting('child-1', 'p1')).toBe(false);
  expect(asks.isWaiting('child-2', 'p2')).toBe(true);
});

it('names a settled request for a moment when nothing else is waiting', () => {
  const { asks, at } = asksAt();

  asks.arrive(deploy('child-1', 'p1'), false);
  expect(asks.settled('child-1', 'p1')).toBeNull();
  at.now = 2000;

  expect(asks.announced?.requestId).toBe('p1');
  expect(asks.isWaiting('child-1', 'p1')).toBe(false);

  at.now = 6000;

  expect(asks.announced).toBeNull();
});

it('puts the open request back first when the call takes over', () => {
  const { asks } = asksAt();

  asks.arrive(deploy('child-1', 'p1'), false);
  asks.arrive(deploy('child-2', 'p2'), false);
  asks.suspend();

  const blocked = asks.arrive(question('child-3', 'e1'), true);

  expect(asks.announced).toBeNull();
  expect(blocked?.opens).toBe(false);

  const next = asks.promote();

  expect(next?.opens).toBe(true);
  expect(asks.announced?.requestId).toBe('p1');
});

it('keeps two sessions apart when their request ids match', () => {
  const { asks } = asksAt();

  asks.arrive(deploy('child-1', 'p1'), false);
  const other = asks.arrive(deploy('child-2', 'p1'), false);

  expect(other?.opens).toBe(false);
  expect(asks.isWaiting('child-1', 'p1')).toBe(true);
  expect(asks.isWaiting('child-2', 'p1')).toBe(false);
});

it('ignores a request it already holds', () => {
  const { asks } = asksAt();

  asks.arrive(deploy('child-1', 'p1'), false);
  asks.arrive(deploy('child-2', 'p2'), false);

  expect(asks.arrive(deploy('child-1', 'p1'), false)).toBeNull();
  expect(asks.arrive(deploy('child-2', 'p2'), false)).toBeNull();
});

it('drops a queued request that settles before it is asked', () => {
  const { asks } = asksAt();

  asks.arrive(deploy('child-1', 'p1'), false);
  asks.arrive(deploy('child-2', 'p2'), false);

  expect(asks.settled('child-2', 'p2')).toBeNull();
  expect(asks.announced?.requestId).toBe('p1');

  asks.settled('child-1', 'p1');

  expect(asks.isWaiting('child-2', 'p2')).toBe(false);
  expect(asks.announced?.requestId).toBe('p1');
});

const sent = 'Sent to the Agent.';

it('leads a request for work that held an answer word with the open request', () => {
  const { asks } = asksAt();

  asks.arrive(deploy('child-1', 'p1'), false);

  expect(asks.covering(sent, 'Yes, and tidy up')).toBe(
    `${relayWords.startedStillWaiting('Run npm run deploy')} ${sent}`,
  );
});

it('does not repeat the open request to a request for work that held no answer', () => {
  const { asks } = asksAt();

  asks.arrive(deploy('child-1', 'p1'), false);

  expect(asks.covering(sent, 'What session is this?')).toBe(sent);
});

it('leads a request for work that named an option with the open question', () => {
  const { asks } = asksAt();

  asks.arrive(
    {
      ...question('child-1', 'e1'),
      choices: ['Measure first', 'Own navigator'],
    },
    false,
  );

  expect(asks.covering('Sent.', 'Measure first, and fix the docs')).toBe(
    `${relayWords.startedStillWaiting('Which lights?')} Sent.`,
  );
});
