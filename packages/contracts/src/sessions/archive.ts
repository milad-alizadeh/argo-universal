import { z } from 'zod';
import { sessionColumns } from '../columns';

/*
 * Archive is accepted only when no Turn runs. The Engine keeps the branch and
 * removes the worktree after 5 seconds; a main Checkout is never removed.
 */
export const SessionArchiveInput = z.strictObject({
  sessionId: sessionColumns.shape.id,
  inspectCheckout: z.literal(true).optional(),
  checkoutApproval: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .optional(),
});

export type SessionArchiveInput = z.infer<typeof SessionArchiveInput>;

export const SessionArchiveOutput = z.strictObject({
  scheduled: z.literal(true).optional(),
  checkoutConfirmation: z
    .strictObject({
      fingerprint: z.string(),
      reason: z.string(),
    })
    .optional(),
});

export type SessionArchiveOutput = z.infer<typeof SessionArchiveOutput>;

/*
 * Unarchive during the Undo window is Undo: the Session and its borrowers come
 * back while the Checkout is still there. After the window, Unarchive clears
 * the archive and recreates a removed Checkout from the saved branch. It
 * returns CONFLICT, and leaves the Session archived, when that branch is gone
 * or the Checkout cannot be recreated. Schedules stay paused.
 */
export const SessionUnarchiveInput = z.strictObject({
  sessionId: sessionColumns.shape.id,
});

export type SessionUnarchiveInput = z.infer<typeof SessionUnarchiveInput>;

export const SessionUnarchiveOutput = z.strictObject({
  resumableSchedules: z
    .array(
      z.strictObject({ sessionId: sessionColumns.shape.id, id: z.string() }),
    )
    .optional(),
});

export type SessionUnarchiveOutput = z.infer<typeof SessionUnarchiveOutput>;
