import { describe, expect, it } from 'vitest';
import {
  sessionsInDrawOrder,
  retainSession,
  sessionAddress,
  type RetainedSessionAddress,
} from './retained-sessions';

const own = (id: string): RetainedSessionAddress => sessionAddress('own', id);

const visit = (sessionIds: string[]): RetainedSessionAddress[] =>
  sessionIds.map(own).reduce(retainSession, []);

const ids = (recent: RetainedSessionAddress[]): string[] =>
  recent.map(({ sessionId }) => sessionId);

const drawnBefore = (
  recent: RetainedSessionAddress[],
  first: string,
  second: string,
): boolean =>
  ids(sessionsInDrawOrder(recent)).indexOf(first) <
  ids(sessionsInDrawOrder(recent)).indexOf(second);

describe('the Session pages kept mounted on a wide window', () => {
  it('keeps the shown Session and the two shown before it', () => {
    expect(ids(visit(['a', 'b', 'c', 'd']))).toEqual(['d', 'c', 'b']);
  });

  it('keeps a Session once however often it is shown', () => {
    expect(ids(visit(['a', 'b', 'a']))).toEqual(['a', 'b']);
  });

  it('keeps the same Session id on two Servers as distinct pages', () => {
    const first = own('a');
    const second = sessionAddress('paired', 'a');

    expect(retainSession([first], second)).toEqual([second, first]);
    expect(first.key).not.toBe(second.key);
  });

  it('holds what it kept while the same Session stays shown', () => {
    const recent = visit(['a', 'b']);

    expect(retainSession(recent, own('b'))).toBe(recent);
  });

  it('draws every kept Session', () => {
    expect(ids(sessionsInDrawOrder(visit(['c', 'a', 'b'])))).toEqual([
      'a',
      'b',
      'c',
    ]);
  });

  // A page the browser moves in the document loses its Feed's scroll position (#1982).
  it('never moves a kept page past another when the person returns to a Session', () => {
    const left = visit(['b', 'a']);
    const returned = retainSession(left, own('b'));

    expect(drawnBefore(returned, 'a', 'b')).toBe(drawnBefore(left, 'a', 'b'));
  });

  it('never moves a kept page past another as Sessions come and go', () => {
    const visits = ['c', 'a', 'b', 'a', 'd', 'c', 'a', 'b', 'd', 'a'];
    let recent: RetainedSessionAddress[] = [];

    for (const sessionId of visits) {
      const next = retainSession(recent, own(sessionId));
      const stayed = new Set(recent).intersection(new Set(next));

      expect(sessionsInDrawOrder(next).filter((id) => stayed.has(id))).toEqual(
        sessionsInDrawOrder(recent).filter((id) => stayed.has(id)),
      );
      recent = next;
    }
  });
});
