import { Change, type SessionPullRequestSummary } from '@repo/contracts';
import {
  sessionChangesSlotId,
  type SlotItemsInput,
} from '@repo/contracts/plugins/wire';
import type { SessionPullRequestContext } from '../../sessions';
import type { PluginServiceDeps } from '../located-plugins';
import { failedOf, fillingPlugins } from './slot-streams';

// The primary pull request a Plugin reports for each Session in a batch, read from the Changes Slot (ADR-0052).
export async function readSessionPullRequests(
  deps: PluginServiceDeps,
  contexts: readonly SessionPullRequestContext[],
): Promise<Map<string, SessionPullRequestSummary>> {
  const result = new Map<string, SessionPullRequestSummary>();

  if (contexts.length === 0) return result;

  const input: SlotItemsInput = {
    slotId: sessionChangesSlotId,
    contexts: [...contexts],
  };

  const failed = failedOf(deps);

  for (const pluginId of await fillingPlugins(deps, input)) {
    const answer = await deps.pluginRuntime.items.items(pluginId, input);

    if (answer.ok) collectPullRequests(result, answer.items);
    else failed(pluginId, input.slotId, answer.reason);
  }

  return result;
}

function collectPullRequests(
  result: Map<string, SessionPullRequestSummary>,
  items: Record<string, readonly unknown[]>,
): void {
  for (const [sessionId, rawItems] of Object.entries(items)) {
    if (result.has(sessionId)) continue;

    const summary = primaryPullRequest(rawItems);

    if (summary) result.set(sessionId, summary);
  }
}

function primaryPullRequest(
  items: readonly unknown[],
): SessionPullRequestSummary | undefined {
  for (const raw of items) {
    const parsed = Change.safeParse(raw);

    if (!parsed.success || !parsed.data.pullRequest) continue;

    const { stage, pullRequest } = parsed.data;

    if (stage === 'open' || stage === 'merged' || stage === 'closed')
      return { number: pullRequest.number, stage, url: pullRequest.url };
  }

  return undefined;
}
