import { z } from 'zod';

export const DelegatedInput = z.strictObject({
  sessionId: z.string(),
  requestId: z.string(),
  title: z.string(),
  kind: z.enum(['permission', 'elicitation']),
});

export type DelegatedInput = z.infer<typeof DelegatedInput>;

export const DelegatedAttention = z.strictObject({
  requests: z.array(DelegatedInput),
});

export type DelegatedAttention = z.infer<typeof DelegatedAttention>;
