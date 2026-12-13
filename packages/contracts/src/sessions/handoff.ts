import { z } from 'zod';
import { sessionColumns } from '../columns';

/*
 * What the new Session's Agent reads: a summary the Session's own Agent writes in one Turn, or the whole
 * transcript of the Session, which Argo writes from the Feed without a Turn, for an Agent that cannot run one.
 */
export const HandoffHandover = z.enum(['summary', 'transcript']);

export type HandoffHandover = z.infer<typeof HandoffHandover>;

// Input of `session.handoff`: continues a Session in a fresh Session in the same Checkout, on its own Agent or another.
export const SessionHandoffInput = z.strictObject({
  sessionId: sessionColumns.shape.id,
  // The Installed Agent the new Session runs; the Session's own Agent when left out.
  agent: sessionColumns.shape.agent.optional(),
  handover: HandoffHandover.default('summary'),
});

export type SessionHandoffInput = z.input<typeof SessionHandoffInput>;
