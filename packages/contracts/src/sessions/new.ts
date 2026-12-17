import { z } from 'zod';
import { sessionColumns } from '../columns';
import { ImageContent, ResourceLink, TextContent } from '../feed/content-block';

// Where a Session runs (ADR-0008): its own worktree, the main checkout, or the worktree its starter owns.
export const CheckoutChoice = z.enum(['worktree', 'main', 'starter']);

export type CheckoutChoice = z.infer<typeof CheckoutChoice>;

export const SessionCheckoutChoice = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('worktree'),
    baseBranch: z.string(),
  }),
  z.strictObject({ type: z.literal('main') }),
]);

export type SessionCheckoutChoice = z.infer<typeof SessionCheckoutChoice>;

// Only a Session may ask for `starter`: the Session it starts runs in the caller's own Checkout (ADR-0008).
export const NewSessionCheckout = z.discriminatedUnion('type', [
  SessionCheckoutChoice.options[0].extend({
    branch: z.string().min(1).optional(),
    takenBranch: z
      .strictObject({
        action: z.enum(['reuse', 'remove']),
        path: z.string().min(1),
      })
      .optional(),
  }),
  SessionCheckoutChoice.options[1],
  z.strictObject({ type: z.literal('starter') }),
]);

export type NewSessionCheckout = z.infer<typeof NewSessionCheckout>;

export const InitialConfigOption = z.strictObject({
  // Cached defaults may disappear when the selected model changes.
  optional: z.boolean().optional(),
  configId: z.string(),
  value: z.union([z.string(), z.boolean()]),
});

export type InitialConfigOption = z.infer<typeof InitialConfigOption>;

// Creation can leave the real Session empty while its configuration is selected.
export const SessionNewInput = z.strictObject({
  projectId: sessionColumns.shape.projectId,
  agent: sessionColumns.shape.agent,
  checkout: NewSessionCheckout,
  configOptions: z.array(InitialConfigOption),
  followUpSuggestions: z.boolean().optional(),
  prompt: z
    .array(
      // A link is an uploaded file (its blob set) or a chosen suggestion's resource (ADR-0023).
      z.discriminatedUnion('type', [TextContent, ImageContent, ResourceLink]),
    )
    .default([]),
});

export type SessionNewInput = z.infer<typeof SessionNewInput>;

// What `session.new` runs with: a Session that runs it gives its own Project and Agent, and the Project's Checkout choice is the default.
export const SessionNewParams = SessionNewInput.extend({
  followThrough: z
    .boolean()
    .optional()
    .describe(
      'Deliver the first Turn result to the starter. Requires a Session caller and a Prompt; with server, the desktop App carries it back.',
    ),
  projectId: SessionNewInput.shape.projectId
    .optional()
    .describe('The Project; a Session that runs this starts in its own.'),
  agent: SessionNewInput.shape.agent
    .optional()
    .describe('The Agent; a Session that runs this starts its own.'),
  checkout: NewSessionCheckout.optional().describe(
    "Where the Session runs; the Project's Checkout choice for new Sessions when left out.",
  ),
  configOptions: z.array(InitialConfigOption).default([]),
});

export type SessionNewParams = z.infer<typeof SessionNewParams>;

// A start with its Project and Agent named; a Checkout left out is the Project's choice.
export type SessionStartParams = Omit<SessionNewInput, 'checkout'> &
  Pick<SessionNewParams, 'checkout' | 'followThrough'>;

export const SessionNewOutput = z.strictObject({
  sessionId: sessionColumns.shape.id,
});

export type SessionNewOutput = z.infer<typeof SessionNewOutput>;

export const SessionOpenError = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('auth-required') }),
  // The Agent will not open this folder until its owner says they trust it.
  z.strictObject({ type: z.literal('trust-required'), path: z.string() }),
  z.strictObject({ type: z.literal('failed'), message: z.string() }),
]);

export type SessionOpenError = z.infer<typeof SessionOpenError>;

// Reads a tRPC client error, which carries more fields than this; not strict.
export const SessionOpenFailureResponse = z.object({
  data: z.object({ openError: SessionOpenError }),
});

// The text of an auth-required open error, wherever no sign-in callout draws it.
export const authRequiredMessage = 'Authentication required';

// A typed open error as one line: the error's message, and the text where no callout draws it.
export const sessionOpenErrorText = (openError: SessionOpenError): string => {
  if (openError.type === 'auth-required') return authRequiredMessage;

  return openError.type === 'trust-required'
    ? `${openError.path} is not trusted`
    : openError.message;
};

export class SessionOpenFailure extends Error {
  public constructor(public readonly openError: SessionOpenError) {
    super(sessionOpenErrorText(openError));
  }
}
