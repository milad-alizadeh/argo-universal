import { describe, expect, it } from 'vitest';
import { sessionHref } from './session-href';

const pairedServer = 'paired-server-key';

describe('sessionHref', () => {
  it('keeps the requested Input identity through the Session route', () => {
    expect(sessionHref('s1', pairedServer, 'request-a')).toEqual({
      pathname: '/sessions/[id]',
      params: { id: 's1', server: pairedServer, request: 'request-a' },
    });
  });

  it.each(['server-device', pairedServer])(
    'names the Session on %s',
    (server) => {
      expect(sessionHref('s1', server)).toEqual({
        pathname: '/sessions/[id]',
        params: { id: 's1', server },
      });
    },
  );
});
