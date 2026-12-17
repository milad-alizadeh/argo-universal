import { z } from 'zod';
import { sessionColumns } from '../columns';

// A Remote starter's Follow-through (ADR-0071): who carried the Prompt and the starter Turn it reports to.
export const RemoteStarter = z.strictObject({
  deviceId: z.string().min(1),
  starterSessionId: z.string().min(1),
  starterTurnId: z.string().min(1),
});

export type RemoteStarter = z.infer<typeof RemoteStarter>;

const sessionSender = {
  type: z.literal('session'),
  sessionId: sessionColumns.shape.id,
  title: z.string().min(1),
};

export const SentPromptSender = z.union([
  z.strictObject({
    ...sessionSender,
    followThrough: z.string().min(1).optional(),
    delegatedResult: z.never().optional(),
    delegatedInput: z.never().optional(),
  }),
  z.strictObject({
    ...sessionSender,
    delegatedInput: z.string().min(1),
    delegatedResult: z.never().optional(),
    followThrough: z.never().optional(),
  }),
  z.strictObject({
    ...sessionSender,
    delegatedResult: z.array(z.string()).min(1),
    delegatedInput: z.never().optional(),
    // Older Queued Prompts have only the sender and the Agent-facing Prompt.
    resultPreview: z
      .strictObject({
        title: z.string().min(1),
        excerpt: z.string().optional(),
      })
      .optional(),
    followThrough: z.never().optional(),
  }),
  z.strictObject({
    type: z.literal('plugin'),
    pluginId: z.string(),
    title: z.string().min(1),
  }),
  z.strictObject({
    type: z.literal('schedule'),
    scheduleId: z.string(),
    title: z.literal('Schedule'),
  }),
  // A confirmed skill offer's Prompt; offers end with the proposed ADR-0012 change, and stored Prompts keep this sender.
  z.strictObject({
    type: z.literal('skill'),
    title: z.literal('Confirmed skill'),
    offerId: z.string(),
    sessionId: sessionColumns.shape.id,
    originTurnId: z.string(),
  }),
  z.strictObject({
    type: z.literal('remote-agent'),
    title: z.literal('Agent on a paired Server'),
    followThrough: RemoteStarter.optional(),
  }),
  // The Conversation (ADR-0064): its Prompts are stored and never drawn.
  z.strictObject({ type: z.literal('conversation') }),
]);

export type SentPromptSender = z.infer<typeof SentPromptSender>;

export const PromptSender = z.union([
  z.strictObject({ type: z.literal('user') }),
  SentPromptSender,
]);

export type PromptSender = z.infer<typeof PromptSender>;
