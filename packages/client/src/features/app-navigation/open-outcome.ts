import type { AppleHandoffUserInfo } from '@repo/contracts';
import { productName } from '@repo/contracts/product-identity';
import type { Href } from 'expo-router';
import {
  appleHandoffOutcome,
  ReceivedAppleHandoffPlace,
} from './apple-handoff-place';
import {
  anotherServer,
  malformed,
  type OpenLinkOutcome,
  type ServerFacts,
} from './open-link-outcome';

export interface Moves {
  navigate: (href: Href) => void;
  lookAt: (serverId: string, go?: () => void) => void;
  // Says why nothing opened.
  refuse: (message: string) => void;
}

const notOpened = `${productName} could not open that link.`;

// A Server that cannot be read leaves the App where it is.
export async function resolved(
  outcome: Promise<OpenLinkOutcome>,
): Promise<OpenLinkOutcome> {
  try {
    return await outcome;
  } catch {
    return { status: 'loading' };
  }
}

export function present(
  outcome: OpenLinkOutcome,
  { navigate, lookAt, refuse }: Moves,
): void {
  if (outcome.status === 'open') return navigate(outcome.href);

  // A link for another Server the App holds opens through the `/open` route once the App looks at that Server.
  if (outcome.status === 'look') {
    const { href } = outcome;

    return lookAt(outcome.serverId, () => navigate(href));
  }

  refuse(outcome.status === 'refused' ? outcome.message : notOpened);
}

export interface PlaceReads {
  serverHandle: string;
  readServerId: (serverHandle: string) => Promise<{ serverId: string }>;
  learnOtherServers: () => Promise<ReadonlyMap<string, string>>;
}

// The other Servers are asked only for a place on one of them, so one that is switched off holds nothing else up.
export async function readPlaceFacts(
  wanted: string | undefined,
  { serverHandle, readServerId, learnOtherServers }: PlaceReads,
): Promise<ServerFacts> {
  const { serverId } = await readServerId(serverHandle);

  const otherServers =
    wanted === serverId ? undefined : await learnOtherServers();

  return { serverId, serverHandle, otherServers };
}

type ReadFacts = (wanted: string | undefined) => Promise<ServerFacts>;

async function placeOutcome(
  userInfo: AppleHandoffUserInfo,
  readFacts: ReadFacts,
): Promise<OpenLinkOutcome> {
  const place = ReceivedAppleHandoffPlace.safeParse(userInfo).data;

  return appleHandoffOutcome(place, await readFacts(place?.serverId));
}

// Opens a place continued by Apple Handoff, from the user info its activity carried; refused the same way as a link.
export async function openContinuedPlace(
  userInfo: AppleHandoffUserInfo,
  readFacts: ReadFacts,
  moves: Moves,
): Promise<void> {
  present(await resolved(placeOutcome(userInfo, readFacts)), moves);
}

// Says why a continued place opens nothing in an App with no Server; nothing keeps it for a later Pairing.
export function refuseContinuedPlace(
  userInfo: AppleHandoffUserInfo,
  refuse: Moves['refuse'],
): void {
  const { success } = ReceivedAppleHandoffPlace.safeParse(userInfo);

  // An App that holds no Server holds none the place could be on.
  refuse((success ? anotherServer : malformed).message);
}
