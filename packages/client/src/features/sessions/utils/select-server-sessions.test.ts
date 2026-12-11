import {
  type InfiniteData,
  InfiniteQueryObserver,
  QueryClient,
} from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import {
  type ServerSessionRows,
  selectServerSessions,
} from './select-server-sessions';

interface Row {
  sessionId: string;
  projectId: string;
  startedBySessionId: string | null;
  activityAt: number;
  status: string;
}

interface Page {
  sessions: Row[];
  nextCursor: string | null;
}

const row = (sessionId: string, status = 'idle', activityAt = 10): Row => ({
  sessionId,
  projectId: 'checkout',
  startedBySessionId: null,
  activityAt,
  status,
});

const pages = (...sessions: Row[]): InfiniteData<Page, string | null> => ({
  pages: [{ sessions, nextCursor: null }],
  pageParams: [null],
});

interface ObservedList {
  current: () => ServerSessionRows<Row>;
  // A live update, as `applySessionListUpdate` writes it: the rows that did not change stay the same objects.
  write: (next: InfiniteData<Page, string | null>) => void;
}

// The list as the App reads it: one query, one observer, the Server's `select`.
function observe(initial: InfiniteData<Page, string | null>): ObservedList {
  const client = new QueryClient();
  const queryKey = ['session.list'];

  client.setQueryData(queryKey, initial);

  const observer = new InfiniteQueryObserver(client, {
    queryKey,
    queryFn: (): Page => ({ sessions: [], nextCursor: null }),
    initialPageParam: null,
    getNextPageParam: (): null => null,
    staleTime: Infinity,
    select: selectServerSessions<Row>({ serverId: 'macbook' }),
  });

  // The App's list is mounted on the query, so it hears every write.
  observer.subscribe(() => {});

  return {
    current: (): ServerSessionRows<Row> => {
      const { data } = observer.getCurrentResult();

      if (!data) throw new Error('The list holds no data');

      return data;
    },
    write: (next): void => {
      client.setQueryData(queryKey, next);
    },
  };
}

describe('selectServerSessions', () => {
  it('lists a Session a page repeats once', () => {
    const { current } = observe(pages(row('perf'), row('chore'), row('perf')));

    expect(current().sessions.map((listed) => listed.sessionId)).toEqual([
      'perf',
      'chore',
    ]);
  });

  it('keys each Session to its Server', () => {
    const { current } = observe(pages(row('perf'), row('chore')));
    const { scoped } = current();

    expect(scoped.map((listed) => listed.originalSessionId)).toEqual([
      'perf',
      'chore',
    ]);
    expect(scoped[0]?.sessionId).not.toBe('perf');
  });

  it('keeps the object of a Session that did not change while another one streams', () => {
    const perf = row('perf');
    const chore = row('chore');
    const { current, write } = observe(pages(perf, chore));
    const before = current();

    write(pages(perf, { ...chore, status: 'running', activityAt: 20 }));

    const after = current();

    expect(after.scoped[0]).toBe(before.scoped[0]);
    expect(after.sessions[0]).toBe(before.sessions[0]);
    expect(after.scoped[1]).not.toBe(before.scoped[1]);
    expect(after.scoped[1]).toMatchObject({ status: 'running' });
  });

  it('keeps the object of a Session that a fresh read lists again with the same fields', () => {
    const { current, write } = observe(pages(row('perf'), row('chore')));
    const before = current();

    // A refetch hands back new objects with the same content.
    write(pages(row('perf'), row('chore', 'running')));

    const after = current();

    expect(after.scoped[0]).toBe(before.scoped[0]);
    expect(after.scoped[1]).not.toBe(before.scoped[1]);
  });
});
