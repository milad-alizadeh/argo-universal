import type { AppleHandoffPlace } from '@repo/contracts';
import { describe, expect, it } from 'vitest';
import { appleHandoffOffering } from './apple-handoff-offering';

const serverIds = new Map([['laptop', 'server-id']]);

const serverIdOf = (handle: string): string | undefined =>
  serverIds.get(handle);

const at = (path: string): AppleHandoffPlace => ({
  version: 1,
  serverId: 'server-id',
  path,
});

const scheduled = '/scheduled';

const sessions = '/sessions';

const picker = '/screen/picker';

interface Offering {
  // What the native module was told, in order.
  sent: (AppleHandoffPlace | null)[];
  show: (href: string, known?: typeof serverIdOf) => void;
  // The Looked-at Server changes to this one before the route is shown.
  lookAt: (serverHandle: string, href: string) => void;
  withdraw: () => void;
}

function offering(): Offering {
  const sent: (AppleHandoffPlace | null)[] = [];
  const offer = appleHandoffOffering((place) => void sent.push(place));

  return {
    sent,
    show: (href, known = serverIdOf) =>
      offer.show({ href, serverHandle: 'laptop', serverIdOf: known }),
    lookAt: (serverHandle, href) =>
      offer.show({ href, serverHandle, serverIdOf }),
    withdraw: offer.withdraw,
  };
}

describe('appleHandoffOffering', () => {
  it('follows the person as they move between Screens', () => {
    const { sent, show } = offering();

    show(sessions);
    show(scheduled);

    expect(sent).toEqual([at(sessions), at(scheduled)]);
  });

  it('tells the Device nothing new while the place stays the same', () => {
    const { sent, show } = offering();

    show(scheduled);
    show(`${scheduled}?draft=typed`);

    expect(sent).toEqual([at(scheduled)]);
  });

  it('withdraws the offer on a move to a route that is never handed off', () => {
    const { sent, show } = offering();

    show(scheduled);
    show('/pair?ticket=abc');
    show('/storybook');

    expect(sent).toEqual([at(scheduled), null]);
  });

  it('withdraws the offer when the App no longer holds a Server', () => {
    const { sent, show, withdraw } = offering();

    show(scheduled);
    withdraw();
    show(scheduled);

    expect(sent).toEqual([at(scheduled), null, at(scheduled)]);
  });

  it('offers nothing before the App has a Server', () => {
    const sent: (AppleHandoffPlace | null)[] = [];
    const offer = appleHandoffOffering((place) => void sent.push(place));

    offer.show({ href: sessions, serverHandle: undefined, serverIdOf });

    expect(sent).toEqual([]);
  });

  it('keeps offering the Screen under a pushed Screen', () => {
    const { sent, show } = offering();

    show(scheduled);
    show(picker);
    show(picker);
    show(sessions);

    expect(sent).toEqual([at(scheduled), at(sessions)]);
  });

  it('withdraws the offer when the Looked-at Server changes under a pushed Screen', () => {
    const { sent, show, lookAt } = offering();

    show(scheduled);
    show(picker);
    lookAt('studio', picker);

    expect(sent).toEqual([at(scheduled), null]);
  });

  it('offers the shown place once the Server has said which one it is', () => {
    const { sent, show } = offering();

    show(scheduled, (handle) => new Map<string, string>().get(handle));
    expect(sent).toEqual([]);

    show(scheduled);

    expect(sent).toEqual([at(scheduled)]);
  });
});
