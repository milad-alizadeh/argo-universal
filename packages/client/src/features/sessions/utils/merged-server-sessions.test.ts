import { describe, expect, it } from 'vitest';
import { mergeServerSessions, serverListKey } from './merged-server-sessions';

interface Listed {
  sessionId: string;
  activityAt: number;
}

const session = (sessionId: string, activityAt: number): Listed => ({
  sessionId,
  activityAt,
});

const ids = (sessions: readonly Listed[]): string[] =>
  sessions.map(({ sessionId }) => sessionId);

const originalIds = (
  sessions: readonly { originalSessionId: string }[],
): string[] => sessions.map(({ originalSessionId }) => originalSessionId);

describe('mergeServerSessions', () => {
  it('lists both Macs’ Sessions together, most recently active first', () => {
    const merged = mergeServerSessions([
      {
        serverId: 'macbook',
        sessions: [session('perf', 90), session('chore', 40)],
        hasMore: false,
      },
      {
        serverId: 'mini',
        sessions: [session('voice', 70), session('lights', 10)],
        hasMore: false,
      },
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
      { serverId: 'macbook', sessions: [session('perf', 90)], hasMore: false },
      { serverId: 'mini', sessions: [session('voice', 70)], hasMore: false },
    ]);

    expect(merged.serverIdOf.get(serverListKey('macbook', 'perf'))).toBe(
      'macbook',
    );
    expect(merged.serverIdOf.get(serverListKey('mini', 'voice'))).toBe('mini');
  });

  it('keeps distinct Servers’ Sessions under separate headings for the same Project id', () => {
    const project = { id: 'same-checkout', name: 'argo-universal' };

    const merged = mergeServerSessions([
      {
        serverId: 'macbook',
        remoteServerName: 'MacBook Pro',
        sessions: [
          { ...session('macbook-session', 90), projectId: project.id },
        ],
        hasMore: false,
      },
      {
        serverId: 'mini',
        remoteServerName: 'Mac mini',
        sessions: [{ ...session('mini-session', 80), projectId: project.id }],
        hasMore: false,
      },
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
      {
        serverId: 'macbook',
        sessions: [session('same', 90)],
        hasMore: false,
      },
      {
        serverId: 'mini',
        sessions: [session('same', 80)],
        hasMore: false,
      },
      {
        serverId: 'mini',
        sessions: [session('same', 80)],
        hasMore: false,
      },
    ]);

    expect(merged.sessions).toHaveLength(2);
    expect(new Set(ids(merged.sessions)).size).toBe(2);
    expect(ids(merged.sessions).map((id) => merged.serverIdOf.get(id))).toEqual(
      ['macbook', 'mini'],
    );
  });

  it('holds back Sessions older than a Server’s unloaded pages could be', () => {
    const merged = mergeServerSessions([
      {
        serverId: 'macbook',
        sessions: [session('perf', 90), session('chore', 60)],
        hasMore: true,
      },
      {
        serverId: 'mini',
        sessions: [session('voice', 70), session('lights', 10)],
        hasMore: false,
      },
    ]);

    // The MacBook Pro's next page may hold Sessions active between 60 and 10, so the Mac mini's older row waits.
    expect(originalIds(merged.sessions)).toEqual(['perf', 'voice', 'chore']);
  });

  it('does not hold the list back for a Server that has loaded nothing yet', () => {
    const merged = mergeServerSessions([
      { serverId: 'macbook', sessions: [], hasMore: true },
      { serverId: 'mini', sessions: [session('voice', 70)], hasMore: false },
    ]);

    expect(originalIds(merged.sessions)).toEqual(['voice']);
  });
});
