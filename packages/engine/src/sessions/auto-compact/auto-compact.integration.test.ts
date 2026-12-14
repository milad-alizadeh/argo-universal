import { expect, it } from 'vitest';
import { z } from 'zod';
import { emptySessionInput, startAcpEngine } from '#mocks/acp-engine';
import { closeTestSession } from '#mocks/close-session';
import {
  requireScriptedProcessAt,
  type ScriptedProcess,
} from '#mocks/scripted-agent';

type PromptReply = NonNullable<
  NonNullable<
    NonNullable<Parameters<typeof startAcpEngine>[0]>['responses']
  >['session/prompt']
>[number];

const SentPrompt = z.object({
  method: z.literal('session/prompt'),
  params: z.object({
    prompt: z.array(z.object({ type: z.string(), text: z.string() })),
  }),
});

// The prompt text of the next `session/prompt` the Engine sent.
async function sentPrompt(process: ScriptedProcess): Promise<string> {
  const sent = SentPrompt.safeParse(await process.receive());

  if (sent.success) return sent.data.params.prompt.map((b) => b.text).join('');

  return sentPrompt(process);
}

const turnReaching = (used: number): PromptReply => ({
  steps: [
    {
      type: 'update' as const,
      update: {
        sessionUpdate: 'available_commands_update' as const,
        availableCommands: [
          { name: 'compact', description: 'Compact the conversation' },
        ],
      },
    },
    {
      type: 'update' as const,
      update: { sessionUpdate: 'usage_update' as const, used, size: 200_000 },
    },
  ],
  result: { stopReason: 'end_turn' as const },
});

const startHost = (used: number): ReturnType<typeof startAcpEngine> =>
  startAcpEngine({
    steps: [],
    responses: {
      'session/prompt': [
        turnReaching(used),
        { result: { stopReason: 'end_turn' } },
      ],
    },
  });

// ADR-0081: an Agent without its own setting compacts when the Turn that reached the count ends.
it('sends the Agent /compact once a Turn ends past the Auto-compact count', async () => {
  const host = await startHost(160_000);
  await host.caller.agent.setAutoCompact({ tokens: 150_000 });

  const created = await host.caller.session.new(emptySessionInput);
  const process = requireScriptedProcessAt(host.agent.processes);
  await host.caller.session.prompt({
    ...created,
    prompt: [{ type: 'text', text: 'Read the logs' }],
  });

  expect(await sentPrompt(process)).toBe('Read the logs');
  expect(await sentPrompt(process)).toBe('/compact');

  await closeTestSession(host, created);
}, 30_000);

it('leaves each Agent its own default until a count is set', async () => {
  const host = await startHost(0);

  await expect(host.caller.agent.getAutoCompact()).resolves.toEqual({
    tokens: null,
  });
});

it('keeps the setting as a token count', async () => {
  const host = await startHost(0);

  await host.caller.agent.setAutoCompact({ tokens: 150_000 });

  await expect(host.caller.agent.getAutoCompact()).resolves.toEqual({
    tokens: 150_000,
  });
});

it('refuses a count below the minimum', async () => {
  const host = await startHost(0);

  await expect(
    host.caller.agent.setAutoCompact({ tokens: 1_000 }),
  ).rejects.toThrow(/too_small/);
});
