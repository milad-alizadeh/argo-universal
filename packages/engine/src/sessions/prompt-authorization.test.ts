import type { ContentBlock } from '@repo/contracts';
import type { CoreHooks } from '@repo/contracts/plugins';
import { expect, it } from 'vitest';
import {
  requireNativeCommandAuthority,
  runPromptSubmitHook,
  startsOwnTurn,
} from './prompt-authorization';

const text = (text: string): ContentBlock[] => [{ type: 'text', text }];

const sampleCommand = '/implement issue-123';

const plainText = 'Please continue';

const starter = {
  type: 'session' as const,
  sessionId: 'starter',
  title: 'Starter',
};

it('lets an Agent’s own Prompt carry a native command, as the person would type it', () => {
  expect(() =>
    requireNativeCommandAuthority(text(sampleCommand), starter),
  ).not.toThrow();
  expect(() =>
    requireNativeCommandAuthority(text('$implement #123'), {
      ...starter,
      followThrough: 'turn-1',
    }),
  ).not.toThrow();
});

it('keeps native commands out of Prompts that carry another sender’s text', () => {
  const carriers = [
    { ...starter, delegatedResult: ['result-1'] },
    { ...starter, delegatedInput: 'input-1' },
    { type: 'plugin' as const, pluginId: 'plugin', title: 'Plugin' },
    {
      type: 'schedule' as const,
      scheduleId: 'schedule',
      title: 'Schedule' as const,
    },
    { type: 'conversation' as const },
  ];

  for (const sender of carriers)
    expect(() =>
      requireNativeCommandAuthority(
        [...text(plainText), ...text(sampleCommand)],
        sender,
      ),
    ).toThrow('A native command');

  expect(() =>
    requireNativeCommandAuthority(
      text('/project/inspect.txt is ready'),
      carriers[0],
    ),
  ).not.toThrow();
});

it('starts an Agent’s native command in a Turn of its own', () => {
  expect(startsOwnTurn({ prompt: text(sampleCommand), sender: starter })).toBe(
    true,
  );
  expect(startsOwnTurn({ prompt: text(plainText), sender: starter })).toBe(
    false,
  );
  expect(
    startsOwnTurn({
      prompt: text(`${plainText}\n${sampleCommand}`),
      sender: starter,
    }),
  ).toBe(false);
  expect(startsOwnTurn({ prompt: text(sampleCommand) })).toBe(false);
});

const promptInput = {
  sessionId: 'session',
  projectId: 'project',
  prompt: text(sampleCommand),
};

const rewrite =
  (value: string): CoreHooks['prompt.submit'] =>
  () =>
    Promise.resolve({ prompt: text(value) });

it('checks the original Prompt when a Hook adds or alters a native command', async () => {
  await expect(
    runPromptSubmitHook(rewrite(sampleCommand), {
      ...promptInput,
      prompt: text(plainText),
    }),
  ).rejects.toThrow('Hook changed a native command');
  await expect(
    runPromptSubmitHook(rewrite('/implement issue-124'), promptInput),
  ).rejects.toThrow('Hook changed a native command');
  await expect(
    runPromptSubmitHook(rewrite(sampleCommand), promptInput),
  ).resolves.toEqual({ prompt: text(sampleCommand) });
});
