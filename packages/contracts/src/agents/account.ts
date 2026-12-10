import { z } from 'zod';

// ACP `auth/status`'s state of the sign-in. `authenticated` means credentials are present, not that they are valid.
export const AgentAccountState = z.enum([
  'authenticated',
  'unauthenticated',
  'not_required',
  'unknown',
]);

export type AgentAccountState = z.infer<typeof AgentAccountState>;

// What an Agent says about the account in use, for display only: never a key.
export const AgentAccountIdentity = z.strictObject({
  label: z.string(),
  email: z.string().optional(),
  organization: z.string().optional(),
});

export type AgentAccountIdentity = z.infer<typeof AgentAccountIdentity>;

// The Agent account of one Installed Agent on this Server. `state` is absent when the Agent advertises no `auth.status`.
export const AgentAccount = z.strictObject({
  agent: z.string().min(1),
  state: AgentAccountState.optional(),
  account: AgentAccountIdentity.optional(),
  // Whether the Agent advertises `auth.logout`.
  signOut: z.boolean(),
  // The Agent's own command line program, which shares the sign-in; absent when Argo does not know it.
  cli: z.string().optional(),
  // A second account can be signed in without stopping Sessions already running (ADR-0080).
  canSwitch: z.boolean(),
  // Sign out also signs out the terminal program. False once new Sessions use another directory.
  sharesCliSignIn: z.boolean(),
  // Sessions with a Turn of this Agent running now, which signing out may stop.
  runningSessions: z.number().int().min(0),
});

export type AgentAccount = z.infer<typeof AgentAccount>;

export const AgentAccountSubject = z.strictObject({ agent: z.string().min(1) });
