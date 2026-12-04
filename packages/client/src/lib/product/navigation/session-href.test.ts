import { describe, expect, it } from 'vitest';
import { sessionHref } from './session-href';

describe('sessionHref', () => {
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
