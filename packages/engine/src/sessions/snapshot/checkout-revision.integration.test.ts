import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { emptySessionInput, startAcpEngine } from '#mocks/acp-engine';
import { waitForAcpSessionIdle } from '#mocks/acp-feed';
import { requireScriptedProcessAt } from '#mocks/scripted-agent';

it('publishes a new Checkout revision when a settled edit keeps the same totals', async () => {
  const host = await startAcpEngine({ steps: [] });
  const { sessionId } = await host.caller.session.new({
    ...emptySessionInput,
    prompt: [{ type: 'text', text: 'Open the Session' }],
  });

  await waitForAcpSessionIdle(host, sessionId);

  const first = await host.caller.session.get({ sessionId });
  const process = requireScriptedProcessAt(host.agent.processes);
  const path = join(first.checkout.path, 'revision.txt');

  await writeFile(path, 'First answer\n');
  await process.play([settledEdit('first')], 'owned-1');
  await expect
    .poll(() => host.caller.session.get({ sessionId }))
    .toMatchObject({
      changes: { files: 1, additions: 1, deletions: 0 },
      checkoutRevision: expect.any(Number),
    });

  const before = await host.caller.session.get({ sessionId });

  await writeFile(path, 'Second answer\n');
  await process.play([settledEdit('second')], 'owned-1');
  await expect
    .poll(() => host.caller.session.get({ sessionId }))
    .toMatchObject({
      changes: before.changes,
      checkoutRevision: (before.checkoutRevision ?? 0) + 1,
    });
});

function settledEdit(toolCallId: string): {
  type: 'update';
  update: {
    sessionUpdate: 'tool_call_update';
    toolCallId: string;
    title: string;
    kind: 'edit';
    status: 'completed';
  };
} {
  return {
    type: 'update',
    update: {
      sessionUpdate: 'tool_call_update',
      toolCallId,
      title: 'Edit revision.txt',
      kind: 'edit',
      status: 'completed',
    },
  };
}
