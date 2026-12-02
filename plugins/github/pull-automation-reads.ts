import type { Argo, NamedQuery } from '@argo/plugin-kit';
import { valueAt, type Json } from './json';
import {
  mergeMethods,
  type MergeMethod,
  type MergeSettings,
} from './pull-automation';
import { bodyOf, call } from './pull-reads';

type Fetch = Argo['fetch'];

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

export type SettingsTarget = { repository: string; projectId: string };

export async function fetchMergeSettings(
  fetch: Fetch,
  { repository, projectId }: SettingsTarget,
): Promise<MergeSettings> {
  return parseSettings(
    await bodyOf(fetch, call(`/repos/${repository}`, projectId), repository),
  );
}

export type AutomationReads = {
  // The repository's merge settings, shared by every pull request of the repository.
  mergeSettings: (target: SettingsTarget) => NamedQuery<MergeSettings>;
};

// Named reads like the pull request's own (ADR-0037): a failed read throws, so Argo keeps the last good answer.
export const defineAutomationReads = (argo: Argo): AutomationReads => ({
  mergeSettings: argo.queries.define(
    'mergeSettings',
    (target: SettingsTarget) => fetchMergeSettings(argo.fetch, target),
    { projectOf: ({ projectId }: SettingsTarget) => projectId },
  ),
});
