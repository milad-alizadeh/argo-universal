import { describe, expect, it } from 'vitest';
import {
  mergeServerSessions,
  type ScopedSession,
  scopeSession,
  type ServerSessionPages,
  serverListKey,
} from './merged-server-sessions';

interface Listed {
  sessionId: string;
  activityAt: number;
  projectId?: string;
}

const session = (sessionId: string, activityAt: number): Listed => ({
  sessionId,
  activityAt,
});

// What a Server's source hands the merge: its Sessions, already keyed to it.
const server = (
  serverId: string,
  sessions: Listed[],
  remoteServerName?: string,
): ServerSessionPages<ScopedSession<Listed>> => ({
  serverId,
  sessions: sessions.map((listed) =>
    scopeSession(listed, { serverId, remoteServerName }),
  ),
});

const ids = (sessions: readonly { sessionId: string }[]): string[] =>
  sessions.map(({ sessionId }) => sessionId);

const originalIds = (
  sessions: readonly { originalSessionId: string }[],
): string[] => sessions.map(({ originalSessionId }) => originalSessionId);

describe('mergeServerSessions', () => {
  it('lists both Macs’ Sessions together, most recently active first', () => {
    const merged = mergeServerSessions([
      server('macbook', [session('perf', 90), session('chore', 40)]),
      server('mini', [session('voice', 70), session('lights', 10)]),
    ]);

    expect(originalIds(merged.sessions)).toEqual([
      'perf',
      'voice',
      'chore',
      'lights',
    ]);
  });

  it('names the Server each Session runs on', () => {
    const merged = mergeServerSessions([
      server('macbook', [session('perf', 90)]),
      server('mini', [session('voice', 70)]),
    ]);

    expect(merged.serverIdOf.get(serverListKey('macbook', 'perf'))).toBe(
      'macbook',
    );
    expect(merged.serverIdOf.get(serverListKey('mini', 'voice'))).toBe('mini');
  });

  it('keeps distinct Servers’ Sessions under separate headings for the same Project id', () => {
    const project = { id: 'same-checkout', name: 'argo-universal' };

    const merged = mergeServerSessions([
      server(
        'macbook',
        [{ ...session('macbook-session', 90), projectId: project.id }],
        'MacBook Pro',
      ),
      server(
        'mini',
        [{ ...session('mini-session', 80), projectId: project.id }],
        'Mac mini',
      ),
    ]);

    expect(new Set(merged.sessions.map((row) => row.projectId)).size).toBe(2);
    expect(
      merged.sessions.map((row) => [
        row.originalSessionId,
        row.remoteServerName,
      ]),
    ).toEqual([
      ['macbook-session', 'MacBook Pro'],
      ['mini-session', 'Mac mini'],
    ]);
  });

  it('lists a Server reached twice once and keeps overlapping Session ids distinct', () => {
    const merged = mergeServerSessions([
      server('macbook', [session('same', 90)]),
      server('mini', [session('same', 80)]),
      server('mini', [session('same', 80)]),
    ]);

    expect(merged.sessions).toHaveLength(2);
    expect(new Set(ids(merged.sessions)).size).toBe(2);
    expect(ids(merged.sessions).map((id) => merged.serverIdOf.get(id))).toEqual(
      ['macbook', 'mini'],
    );
  });

  it('keeps older Sessions from a paired Server when another Server’s rows arrive', () => {
    const mini = server('mini', [session('voice', 70), session('lights', 10)]);

    const macbook = server('macbook', [
      session('perf', 90),
      session('chore', 60),
    ]);

    expect(originalIds(mergeServerSessions([mini]).sessions)).toEqual([
      'voice',
      'lights',
    ]);
    expect(originalIds(mergeServerSessions([macbook, mini]).sessions)).toEqual([
      'perf',
      'voice',
      'chore',
      'lights',
    ]);
  });

  it('lists Sessions while another Server has loaded nothing yet', () => {
    const merged = mergeServerSessions([
      server('macbook', []),
      server('mini', [session('voice', 70)]),
    ]);

    expect(originalIds(merged.sessions)).toEqual(['voice']);
  });

  it('hands on the objects the Servers listed, not copies', () => {
    const macbook = server('macbook', [session('perf', 90)]);
    const merged = mergeServerSessions([macbook]);

    expect(merged.sessions[0]).toBe(macbook.sessions[0]);
  });
});
