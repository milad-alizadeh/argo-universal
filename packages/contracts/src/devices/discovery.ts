import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { z } from 'zod';
import { productCompatibility } from '../product-identity';

// A Server announces itself as `_argo._tcp` while Local network access is on (ADR-0045). The type is declared in the App's iOS config too.
export const discoveryServiceType = productCompatibility.discoveryService;

export const discoveryProtocol = 'tcp';

export const defaultServerPort = 7337;

// The announcement's TXT field holding the hash of the Server's static public key: what survives a rename, a new router and a new address. The key itself is never announced; it reaches an App out of band (ADR-0045).
export const discoveryKeyHashField = 'keyhash';

// The TXT field holding the computer's name. The instance name carries a piece of the key hash to stay unique, so the name an owner reads travels here.
export const discoveryNameField = 'name';

const keyHashBytes = 16;

// One digest of the key, the source of everything an announcement derives from it, so the Server and the App cannot disagree.
const keyDigest = (publicKey: string): Uint8Array =>
  sha256(utf8ToBytes(publicKey)).subarray(0, keyHashBytes);

/*
 * What an announcement carries in place of the Server's static public key: the first 16 bytes of its SHA-256, base64url.
 * A matching hint only: the handshake, not this, proves who answers.
 */
export function keyHashOf(publicKey: string): string {
  return btoa(String.fromCharCode(...keyDigest(publicKey)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

// The same digest in hex, for the Server's mDNS host label: base64url can hold `_`, which a DNS label cannot. 32 digits fit the 63 a label allows.
export const keyHostLabelOf = (publicKey: string): string =>
  bytesToHex(keyDigest(publicKey));

// What an App sees of a Server on the local network. Unauthenticated: the handshake, not this record, proves who answers.
export const DiscoveredServer = z.strictObject({
  // The computer's name when it announced itself.
  name: z.string(),
  keyHash: z.string(),
  addresses: z.array(z.string()),
  port: z.int(),
});

export type DiscoveredServer = z.infer<typeof DiscoveredServer>;

// What a platform's mDNS browser hands over about one announcement. The peer is unauthenticated: every field is untrusted.
export interface Announced {
  name: string;
  txt: unknown;
  addresses: string[];
  port: number;
}

const ipv4 = /^\d+\.\d+\.\d+\.\d+$/;

const Txt = z.looseObject({
  [discoveryKeyHashField]: z.coerce.string(),
  [discoveryNameField]: z.coerce.string().optional(),
});

const keyHashIn = (found: Announced): string => {
  const parsed = Txt.safeParse(found.txt);

  return parsed.success ? (parsed.data[discoveryKeyHashField] ?? '') : '';
};

// The computer's name when the announcement says it, else the instance name an older Server announced.
const nameIn = (found: Announced): string => {
  const parsed = Txt.safeParse(found.txt);

  return (parsed.success && parsed.data[discoveryNameField]) || found.name;
};

// An announcement worth listing: it carries a key hash and parses as a `DiscoveredServer`. IPv6 is left out.
export function toDiscoveredServer(
  found: Announced,
): DiscoveredServer | undefined {
  const parsed = DiscoveredServer.safeParse({
    name: nameIn(found),
    keyHash: keyHashIn(found),
    addresses: found.addresses.filter((address) => ipv4.test(address)),
    port: found.port,
  });

  return parsed.success && parsed.data.keyHash ? parsed.data : undefined;
}

// Every Argo Server heard so far, by the name the platform hears it under and its key hash: two Servers announcing one name stay two. One that is removed is dropped, and a removal names only the instance. Each change reports the whole list.
export class HeardServers {
  private readonly servers = new Map<
    string,
    { id: string; server: DiscoveredServer }
  >();

  public constructor(
    private readonly listener: (servers: readonly DiscoveredServer[]) => void,
  ) {}

  public up(id: string, found: Announced): void {
    const server = toDiscoveredServer(found);

    if (server) this.servers.set(`${id}\0${server.keyHash}`, { id, server });
    this.report();
  }

  public down(id: string): void {
    for (const [key, heard] of this.servers)
      if (heard.id === id) this.servers.delete(key);
    this.report();
  }

  private report(): void {
    this.listener([...this.servers.values()].map(({ server }) => server));
  }
}
