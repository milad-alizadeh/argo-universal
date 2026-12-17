import { z } from 'zod';

// A folder its owner has said an Agent may open; the Agent named it when it refused.
export const AgentTrustFolderInput = z.strictObject({
  path: z.string().min(1),
});

export type AgentTrustFolderInput = z.infer<typeof AgentTrustFolderInput>;
