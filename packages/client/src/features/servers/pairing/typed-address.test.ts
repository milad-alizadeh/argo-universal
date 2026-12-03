import { describe, expect, it } from 'vitest';
import { readTypedAddress } from './typed-address';

const magicDns = 'studio.tailnet.ts.net';

const ipv4 = [192, 0, 2, 10].join('.');

const ipv6 = ['fd7a', '115c', 'a1e0', '', '1'].join(':');

describe('readTypedAddress', () => {
  it('reads host:port and an http link that carries a port', () => {
    const at = { host: magicDns, port: 4000 };

    expect(readTypedAddress(`${magicDns}:4000`)).toEqual(at);
    expect(readTypedAddress(` https://${magicDns}:4000 `)).toEqual(at);
  });

  it.each([
    [' milads-mac-mini ', 'milads-mac-mini'],
    [magicDns, magicDns],
    [ipv4, ipv4],
    [ipv6, ipv6],
  ])('uses the default Server port for %s', (text, host) => {
    expect(readTypedAddress(text)).toEqual({ host, port: 7337 });
  });

  it('preserves an explicit port on an IPv6 address', () => {
    expect(readTypedAddress(`[${ipv6}]:4000`)).toEqual({
      host: ipv6,
      port: 4000,
    });
  });
});
