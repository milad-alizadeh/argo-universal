import { z } from 'zod';

// The place an App offers by Apple Handoff, as its activity's user info (ADR-0076).
export const AppleHandoffPlace = z.object({
  version: z.literal(1),
  // The id the Server gives its Screen links, never the App's own handle for it.
  serverId: z.string().min(1),
  // The route path with its search params.
  path: z.string(),
});

export type AppleHandoffPlace = z.infer<typeof AppleHandoffPlace>;
