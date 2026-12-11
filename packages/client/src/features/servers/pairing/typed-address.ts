import { defaultServerPort } from '@repo/contracts';
import { z } from 'zod';
import type { ServerAddress } from '#features/connection';
import { addressOfUrl } from './qr-addresses';

const highestPort = 65_535;

const hostAndPort = /^(\[[^\]]+\]|[a-z\d_.-]+)(?::([1-9]\d{0,4}))?$/i;

const ipv6Address = (host: string): boolean => z.regexes.ipv6.test(host);

// Both desktop and mobile can use DNS names, IP addresses and the links shown beside the code.
export function readTypedAddress(
  typed: string | undefined,
): ServerAddress | undefined {
  const text = typed?.trim() ?? '';
  const [, hostname, portText] = hostAndPort.exec(text) ?? [];

  if (hostname) {
    const host = hostname.replaceAll(/^\[|\]$/g, '');
    const port = portText === undefined ? defaultServerPort : Number(portText);

    if (port <= highestPort && (!hostname.startsWith('[') || ipv6Address(host)))
      return { host, port };

    return undefined;
  }

  if (ipv6Address(text)) return { host: text, port: defaultServerPort };
  const [linked] = addressOfUrl(text);

  return linked && linked.port > 0 && linked.port <= highestPort
    ? linked
    : undefined;
}
