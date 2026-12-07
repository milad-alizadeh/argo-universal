import type { AppleHandoffUserInfo } from '@repo/contracts';
import { productName } from '@repo/contracts/product-identity';
import type { Href } from 'expo-router';
import {
  appleHandoffOutcome,
  ReceivedAppleHandoffPlace,
} from './apple-handoff-place';
import type { OpenLinkOutcome, ServerFacts } from './open-link-outcome';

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

const placeOutcome = async (
  userInfo: AppleHandoffUserInfo,
  readFacts: () => Promise<ServerFacts>,
): Promise<OpenLinkOutcome> =>
  appleHandoffOutcome(
    ReceivedAppleHandoffPlace.safeParse(userInfo).data,
    await readFacts(),
  );

// Opens a place continued by Apple Handoff, from the user info its activity carried; refused the same way as a link.
export async function openContinuedPlace(
  userInfo: AppleHandoffUserInfo,
  readFacts: () => Promise<ServerFacts>,
  moves: Moves,
): Promise<void> {
  present(await resolved(placeOutcome(userInfo, readFacts)), moves);
}

// An App that holds no Server holds none a place could be on. No place names the empty id.
const holdingNoServer: ServerFacts = {
  serverId: '',
  serverHandle: '',
  otherServers: new Map(),
};

// Says why a continued place opens nothing in an App with no Server; nothing keeps it for a later Pairing.
export const refuseContinuedPlace = (
  userInfo: AppleHandoffUserInfo,
  refuse: Moves['refuse'],
): Promise<void> =>
  openContinuedPlace(userInfo, () => Promise.resolve(holdingNoServer), {
    navigate: (): void => undefined,
    lookAt: (): void => undefined,
    refuse,
  });
