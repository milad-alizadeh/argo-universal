import { RequestError } from '@agentclientprotocol/sdk/unstable';
import type { ScriptedResponse } from '@repo/mocks/agent/scripted-responses';
import { expect, it } from 'vitest';
import { startAcpEngine } from '#mocks/acp-engine';
import { connectNotificationApp } from '#mocks/notification-app';

const endings: {
  reason: string;
  response: ScriptedResponse<'session/prompt'>;
}[] = [
  { reason: 'refusal', response: { result: { stopReason: 'refusal' } } },
  { reason: 'auth_required', response: { error: RequestError.authRequired() } },
];

it.each(endings)(
  'does not notify for a committed $reason ending without an Unread reply',
  async ({ response }) => {
    const host = await startAcpEngine({
      steps: [],
      responses: { 'session/prompt': [response] },
    });

    const app = connectNotificationApp(host.url);
    await app.ready;
    await app.client.session.prompt.mutate({
      sessionId: 'session-1',
      prompt: [{ type: 'text', text: 'Finish the Turn' }],
    });
    await expect
      .poll(async () => {
        const feed = await host.caller.feed.page({
          sessionId: 'session-1',
          direction: 'tail',
        });

        return feed.rows.some(
          (row) =>
            row.sessionUpdate === 'notice' && Boolean(row._meta?.argo?.turnEnd),
        );
      })
      .toBe(true);
    // The committed ending above is the source of desktop notification delivery.
    await new Promise<void>((resolve) => setTimeout(resolve, 60));
    expect(app.notifications).toEqual([]);
  },
);
