import { z } from 'zod';
import { SentPromptSender } from '../feed/prompt-sender';
import { SessionPromptInput } from './prompt';

export const QueuedPromptId = z.string().min(1).brand<'QueuedPromptId'>();

export type QueuedPromptId = z.infer<typeof QueuedPromptId>;

export const QueueEditToken = z.string().min(1).brand<'QueueEditToken'>();

export type QueueEditToken = z.infer<typeof QueueEditToken>;

export const QueuedPrompt = z.strictObject({
  id: QueuedPromptId,
  prompt: SessionPromptInput.shape.prompt,
  revision: z.int().nonnegative(),
  followUpSuggestions: SessionPromptInput.shape.followUpSuggestions,
  // A Plugin's Prompt keeps its sender (ADR-0055); the person's own Prompts carry none.
  sender: SentPromptSender.optional(),
  // When the Server queued it, in Unix milliseconds; rows queued before it was kept have none.
  queuedAt: z.int().nonnegative().optional(),
});

export type QueuedPrompt = z.infer<typeof QueuedPrompt>;

export const PromptQueue = z.strictObject({
  items: z.array(QueuedPrompt),
  pauseReason: z.string().nullable(),
});

export type PromptQueue = z.infer<typeof PromptQueue>;

export const emptyPromptQueue = (): PromptQueue => ({
  items: [],
  pauseReason: null,
});

export const QueueCommand = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('append'),
    prompt: SessionPromptInput.shape.prompt,
    followUpSuggestions: SessionPromptInput.shape.followUpSuggestions,
  }),
  z.strictObject({
    action: z.literal('hold'),
    id: QueuedPromptId,
    revision: z.int(),
    token: QueueEditToken,
  }),
  z.strictObject({
    action: z.literal('save'),
    id: QueuedPromptId,
    revision: z.int(),
    token: QueueEditToken,
    prompt: SessionPromptInput.shape.prompt,
  }),
  z.strictObject({
    action: z.literal('release'),
    id: QueuedPromptId,
    token: QueueEditToken,
  }),
  z.strictObject({
    action: z.literal('delete'),
    id: QueuedPromptId,
    revision: z.int(),
  }),
  z.strictObject({
    action: z.literal('move'),
    id: QueuedPromptId,
    revision: z.int(),
    beforeId: QueuedPromptId.nullable(),
  }),
  z.strictObject({ action: z.literal('resume') }),
  z.strictObject({
    action: z.literal('steer'),
    id: QueuedPromptId,
    revision: z.int(),
  }),
]);

export type QueueCommand = z.infer<typeof QueueCommand>;

export const SessionQueueInput = z.strictObject({
  sessionId: SessionPromptInput.shape.sessionId,
  command: QueueCommand,
});

export type SessionQueueInput = z.infer<typeof SessionQueueInput>;

// Input of `session.resumeQueue`: the Session whose paused Prompt queue runs again.
export const SessionResumeQueueInput = z.strictObject({
  sessionId: SessionPromptInput.shape.sessionId,
});

export type SessionResumeQueueInput = z.infer<typeof SessionResumeQueueInput>;
