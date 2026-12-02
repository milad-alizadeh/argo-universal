import type { Argo, NamedQuery } from '@argo/plugin-kit';
import { text, valueAt, type Json } from './json';
import {
  mergeMethods,
  type AutoMergeInfo,
  type MergeMethod,
  type MergeSettings,
} from './pull-automation';
import { invalidAutoMerge } from './pull-graphql';
import { bodyOf, call, type PullTarget } from './pull-reads';

type Fetch = Argo['fetch'];

/*
 * The pull request's REST record says both: `node_id` names it for the GraphQL mutations, `auto_merge` whether it is on.
 * GitHub always sends `auto_merge`, null when off; a record without it is refused rather than read as off.
 */
function parseAutoMerge(body: string): AutoMergeInfo {
  let pull: Json;

  try {
    pull = JSON.parse(body);
  } catch {
    throw new Error(invalidAutoMerge);
  }

  const autoMerge = valueAt(pull, ['auto_merge']);

  if (autoMerge === undefined) throw new Error(invalidAutoMerge);

  return {
    nodeId: text(pull, invalidAutoMerge, 'node_id'),
    on: autoMerge !== null,
  };
}

function methodsOf(repository: Json): MergeMethod[] {
  const allowed: Record<MergeMethod, string> = {
    SQUASH: 'allow_squash_merge',
    MERGE: 'allow_merge_commit',
    REBASE: 'allow_rebase_merge',
  };

  return mergeMethods.filter(
    (method) => valueAt(repository, [allowed[method]]) === true,
  );
}

function parseSettings(body: string): MergeSettings {
  const repository: Json = JSON.parse(body);
  const allowed = valueAt(repository, ['allow_auto_merge']);

  // GitHub leaves the field out for a person who cannot change the repository, which is read as not allowed.
  return { allowed: allowed === true, methods: methodsOf(repository) };
}

export type AutomationTarget = PullTarget;

export type SettingsTarget = { repository: string; projectId: string };

export async function fetchAutoMerge(
  fetch: Fetch,
  target: AutomationTarget,
): Promise<AutoMergeInfo> {
  const subject = `${target.repository}#${target.number}`;

  return parseAutoMerge(
    await bodyOf(
      fetch,
      call(
        `/repos/${target.repository}/pulls/${target.number}`,
        target.projectId,
      ),
      subject,
    ),
  );
}

export async function fetchMergeSettings(
  fetch: Fetch,
  { repository, projectId }: SettingsTarget,
): Promise<MergeSettings> {
  return parseSettings(
    await bodyOf(fetch, call(`/repos/${repository}`, projectId), repository),
  );
}

export type AutomationReads = {
  /*
   * The pull request's auto-merge, from the same REST record as the pull request: a GET GitHub answers 304 while nothing
   * changed, so it costs no rate limit, where a GraphQL read cost one on every refresh.
   */
  autoMerge: (target: AutomationTarget) => NamedQuery<AutoMergeInfo>;
  // The repository's merge settings, shared by every pull request of the repository.
  mergeSettings: (target: SettingsTarget) => NamedQuery<MergeSettings>;
};

// Named reads like the pull request's own (ADR-0037): a failed read throws, so Argo keeps the last good answer.
export const defineAutomationReads = (argo: Argo): AutomationReads => ({
  autoMerge: argo.queries.define(
    'autoMerge',
    (target: AutomationTarget) => fetchAutoMerge(argo.fetch, target),
    { projectOf: ({ projectId }: AutomationTarget) => projectId },
  ),
  mergeSettings: argo.queries.define(
    'mergeSettings',
    (target: SettingsTarget) => fetchMergeSettings(argo.fetch, target),
    { projectOf: ({ projectId }: SettingsTarget) => projectId },
  ),
});
