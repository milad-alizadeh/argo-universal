import { z } from 'zod';

const state = z.string().regex(/^[a-zA-Z0-9.,: -]{1,100}$/);

const AppDiagnostic = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('socket-close'),
    code: z.number().int().min(0).max(4999),
    reason: z.string().max(123),
    side: z.enum(['App', 'Server', 'unknown']),
    pongTimedOut: z.boolean(),
  }),
  z.object({
    kind: z.enum([
      'app-state',
      'network-path',
      'peer',
      'ice',
      'audio-interruption',
      'connection',
    ]),
    state,
  }),
  z.object({
    kind: z.literal('rtp'),
    sent: z.number().int().nonnegative(),
    received: z.number().int().nonnegative(),
  }),
]);

export type AppDiagnostic = z.infer<typeof AppDiagnostic>;

export const ConversationDiagnostics = z.object({
  conversationId: z.uuid(),
  events: z
    .array(
      z.object({
        at: z.number().int().nonnegative(),
        event: AppDiagnostic,
      }),
    )
    .min(1)
    .max(32),
});

export type ConversationDiagnostics = z.infer<typeof ConversationDiagnostics>;
