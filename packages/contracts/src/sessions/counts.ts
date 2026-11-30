import { z } from 'zod';

export const SessionCounts = z.strictObject({
  // Every Session that needs input or is Unread.
  attention: z.int(),
  // Those of them that Scheduled lists rather than Sessions: a task's Session and the Sessions it started.
  scheduledAttention: z.int(),
  running: z.int(),
});

export type SessionCounts = z.infer<typeof SessionCounts>;
