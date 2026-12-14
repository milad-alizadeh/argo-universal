import type { SlashCommand } from '@repo/contracts';
import { QueuedPrompt, emptyPromptQueue } from '@repo/contracts';
import { expect, it } from 'vitest';
import { promptedCompact, shouldAutoCompact } from './auto-compact-watch';

const compactCommand: SlashCommand = {
  name: 'compact',
  description: 'Compact the conversation',
};

const waiting = QueuedPrompt.parse({
  id: 'queued-1',
  prompt: [{ type: 'text', text: 'Next' }],
  revision: 0,
});

const session = {
  usage: { used: 160_000, size: 200_000 },
  slashCommands: [compactCommand],
  promptQueue: emptyPromptQueue(),
};

const decision = {
  setting: { tokens: 150_000 },
  session,
  ended: { stopReason: 'end_turn' },
  compactedAbove: false,
};

it('compacts a Session whose context reached the count when its Turn ends', () => {
  expect(shouldAutoCompact(decision)).toBe(true);
});

it.each([
  { case: 'it is off', change: { setting: { tokens: null } } },
  {
    case: 'the context is below the count',
    change: { session: { ...session, usage: { used: 90_000, size: 200_000 } } },
  },
  {
    case: 'the Agent offers no /compact',
    change: { session: { ...session, slashCommands: [] } },
  },
  {
    case: 'a Prompt waits in the queue',
    change: {
      session: {
        ...session,
        promptQueue: { ...emptyPromptQueue(), items: [waiting] },
      },
    },
  },
  {
    case: 'the Turn was cancelled',
    change: { ended: { stopReason: 'cancelled' } },
  },
  {
    case: 'it compacted and has not read below the count since',
    change: { compactedAbove: true },
  },
])('leaves the Session alone when $case', ({ change }) => {
  expect(shouldAutoCompact({ ...decision, ...change })).toBe(false);
});

const promptOf = (text: string): Parameters<typeof promptedCompact>[0] => ({
  acpPrompt: { sessionId: 'session-1', prompt: [{ type: 'text', text }] },
});

// A compaction the person ran counts too, so Auto-compact does not run a second one behind it.
it('reads a Turn prompted with /compact as a compaction', () => {
  expect(promptedCompact(promptOf('/compact'))).toBe(true);
});

it('reads any other Prompt as no compaction', () => {
  expect(promptedCompact(promptOf('/compact-notes and more'))).toBe(false);
  expect(promptedCompact({ acpPrompt: null })).toBe(false);
});
