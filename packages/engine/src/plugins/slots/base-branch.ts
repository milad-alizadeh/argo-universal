import {
  SessionComparisonItem,
  sessionComparisonSlotId,
  type SlotItemsInput,
} from '@repo/contracts/plugins/wire';
import type { BaseBranchSession } from '../../sessions';
import type { PluginServiceDeps } from '../located-plugins';
import { fillingPlugins, failedOf } from './slot-streams';

/*
 * The branch the first Plugin in Slot order names for a Session's work to merge into, or null when none does
 * (ADR-0052). Plugins answer from what they keep, and Argo's kept Slot answers stand until a Plugin says they changed.
 */
export async function readBaseBranch(
  deps: PluginServiceDeps,
  session: BaseBranchSession,
): Promise<string | null> {
  const input: SlotItemsInput = {
    slotId: sessionComparisonSlotId,
    contexts: [session],
  };

  const failed = failedOf(deps);

  for (const pluginId of await fillingPlugins(deps, input)) {
    const answer = await deps.pluginRuntime.items.items(pluginId, input);

    if (answer.ok) {
      const branch = branchOf(answer.items[session.sessionId]);

      if (branch) return branch;
    } else failed(pluginId, input.slotId, answer.reason);
  }

  return null;
}

function branchOf(items: readonly unknown[] = []): string | null {
  const named = SessionComparisonItem.safeParse(items[0]);

  return named.success ? named.data.branch : null;
}
