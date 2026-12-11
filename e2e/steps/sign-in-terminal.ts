import type { CDPSession, Locator, Page } from '@playwright/test';
import { z } from 'zod';
import { expect, test } from '../fixtures';
import { Given, Then, When } from './fixtures';
import { framesMatching } from './web-socket-frames';

const OutputSubscription = z.object({
  id: z.number(),
  method: z.literal('subscription'),
  params: z.object({ path: z.literal('agents.authTerminalOutput') }),
});

const Poll = z.object({
  method: z.literal('query'),
  params: z.object({ path: z.literal('agents.authTerminal') }),
});

const Stop = z.object({
  id: z.number(),
  method: z.literal('subscription.stop'),
});

const SubscriptionStopped = z.object({
  id: z.number(),
  result: z.object({ type: z.literal('stopped') }),
});

type Requests = {
  subscriptions: number;
  polls: number;
  active: Set<number>;
  // Keeps the DevTools session alive for the page; nothing else reads it.
  session?: CDPSession;
};

type SocketFrame = { requestId: string; response: { payloadData: string } };

const requestsOf = new WeakMap<Page, Requests>();

const subscriptionsBySocket = new WeakMap<Page, Map<string, Set<number>>>();

function socketSubscriptions(page: Page, requestId: string): Set<number> {
  const sockets =
    subscriptionsBySocket.get(page) ?? new Map<string, Set<number>>();

  subscriptionsBySocket.set(page, sockets);
  const ids = sockets.get(requestId) ?? new Set<number>();

  sockets.set(requestId, ids);

  return ids;
}

function forgetSubscription(page: Page, id: number, requests: Requests): void {
  requests.active.delete(id);

  for (const ids of subscriptionsBySocket.get(page)?.values() ?? [])
    ids.delete(id);
}

function countSent(page: Page, event: SocketFrame, requests: Requests): void {
  for (const request of framesMatching(
    event.response.payloadData,
    OutputSubscription,
  )) {
    requests.subscriptions += 1;
    requests.active.add(request.id);
    socketSubscriptions(page, event.requestId).add(request.id);
  }

  requests.polls += framesMatching(event.response.payloadData, Poll).length;

  for (const request of framesMatching(event.response.payloadData, Stop))
    forgetSubscription(page, request.id, requests);
}

function countReceived(page: Page, payload: string, requests: Requests): void {
  for (const reply of framesMatching(payload, SubscriptionStopped))
    forgetSubscription(page, reply.id, requests);
}

function closeSocket(page: Page, requestId: string, requests: Requests): void {
  const ids = subscriptionsBySocket.get(page)?.get(requestId);

  if (!ids) return;

  for (const id of ids) requests.active.delete(id);

  subscriptionsBySocket.get(page)?.delete(requestId);
}

/*
 * The App's socket is already open when counting starts. page.on('websocket')
 * never fires for that socket, so the subscription it sends afterwards is missed.
 */
async function watchTerminalSockets(
  page: Page,
  requests: Requests,
): Promise<void> {
  const session = await page.context().newCDPSession(page);

  requests.session = session;
  await session.send('Network.enable');
  session.on('Network.webSocketFrameSent', (event: SocketFrame): void => {
    countSent(page, event, requests);
  });
  session.on('Network.webSocketFrameReceived', (event: SocketFrame): void => {
    countReceived(page, event.response.payloadData, requests);
  });
  session.on(
    'Network.webSocketClosed',
    (event: { requestId: string }): void => {
      closeSocket(page, event.requestId, requests);
    },
  );
}

Given(
  'sign-in terminal requests are observed',
  async ({ page }): Promise<void> => {
    const requests = { subscriptions: 0, polls: 0, active: new Set<number>() };

    requestsOf.set(page, requests);
    await watchTerminalSockets(page, requests);
  },
);

const terminal = (page: Page): Locator =>
  page.getByRole('region', { name: 'Agent sign-in terminal' });

Then(
  'the sign-in terminal shows {string}',
  async ({ page }, prompt: string) => {
    await expect(terminal(page).getByText(prompt).first()).toBeVisible();

    const path = test.info().outputPath('sign-in-terminal.png');

    await page.screenshot({ path });
    await test
      .info()
      .attach('Sign-in terminal', { path, contentType: 'image/png' });
  },
);

Then(
  'the sign-in terminal uses one subscription and no polling requests',
  ({ page }) => {
    expect(requestsOf.get(page)).toMatchObject({ subscriptions: 1, polls: 0 });
  },
);

When('I press Enter in the sign-in terminal', async ({ page }) => {
  await terminal(page).getByRole('textbox').press('Enter');
});

Then('no sign-in terminal subscription remains open', async ({ page }) => {
  await expect.poll(() => requestsOf.get(page)?.active.size).toBe(0);
});
