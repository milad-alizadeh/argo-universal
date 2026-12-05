import { describe, expect, it } from 'vitest';
import { sessionHref } from './session-href';

describe('sessionHref', () => {
  it('keeps the requested Input identity through the Session route', () => {
    expect(sessionHref('s1', 'paired-server-key', 'request-a')).toEqual({
      pathname: '/sessions/[id]',
      params: { id: 's1', server: 'paired-server-key', request: 'request-a' },
    });
  });

  it.each(['server-device', 'paired-server-key'])(
    'names the Session on %s',
    (server) => {
      expect(sessionHref('s1', server)).toEqual({
        pathname: '/sessions/[id]',
        params: { id: 's1', server },
      });
    },
  );
});
