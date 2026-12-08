import type { NewSessionRequest } from '@agentclientprotocol/sdk/unstable';
import { session } from '@repo/db/schema';
import { acpConfiguration } from '@repo/mocks/agent/acp-configuration';
import { fixtureAgents } from '@repo/mocks/agent/app-fixtures';
import { eq } from 'drizzle-orm';
import { expect, it } from 'vitest';
import { emptySessionInput, startAcpEngine } from '#mocks/acp-engine';
import { plain } from '#mocks/plain-feed';

const configuredSessionId = 'configured-session';

async function closeFeed(feed: AsyncIterator<unknown>): Promise<void> {
  await feed.return?.();
}

it.each(fixtureAgents.map(({ agent }) => agent))(
  'an empty Session shows configuration returned for its actual Checkout before any prompt',
  async (agentId) => {
    const sessionInput = { ...emptySessionInput, agent: agentId };
    const openings: NewSessionRequest[] = [];

    const host = await startAcpEngine(
      {
        steps: [],
        responses: {
          'session/new': [
            {
              requests: openings,
              result: {
                sessionId: configuredSessionId,
                configOptions: acpConfiguration.map((option) => ({
                  ...option,
                  description: 'Checkout configuration',
                })),
              },
            },
          ],
        },
      },
      undefined,
      agentId,
    );

    const created = await host.caller.session.new(sessionInput);

    const feed = (
      await plain(host.caller.feed.subscribe({ ...created, after: null }))
    )[Symbol.asyncIterator]();

    const update = await feed.next();
    expect(update.value).toMatchObject({
      type: 'snapshot',
      snapshot: {
        activeTurnId: null,
        configOptions: [
          {
            configId: 'model',
            currentValue: 'large',
            description: expect.any(String),
          },
          { configId: 'effort', currentValue: 'high' },
          { configId: 'mode', currentValue: 'code' },
          { configId: 'fast', currentValue: false },
        ],
      },
    });
    expect(openings[0]?.cwd).toBe(
      host.database
        .select({ cwd: session.checkoutPath })
        .from(session)
        .where(eq(session.id, created.sessionId))
        .get()?.cwd,
    );
    await closeFeed(feed);
  },
);
