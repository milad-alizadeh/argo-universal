import type { Argo, ProjectDetailsItem } from '@argo/plugin-kit';
import { call, isRateLimit } from './pull-reads';
import { repositoryOfOrigin } from './pull-reference';

const forbiddenStatus = 403;

type Repository = { projectId: string; repository: string };

export function registerProjectAccess(argo: Argo): void {
  const needsAccess = argo.queries.define(
    'projectRepositoryAccess',
    async ({ projectId, repository }: Repository) => {
      const reply = await argo.fetch(
        ...call(`/repos/${repository}`, projectId),
      );
      return reply?.status === forbiddenStatus && !isRateLimit(reply);
    },
    { projectOf: ({ projectId }) => projectId },
  );

  argo.slots.register('argo/project/details/v1', async ({ contexts }) => {
    const projects = new Map(
      (await argo.projects.list()).map(({ id, originUrl }) => [id, originUrl]),
    );

    return Object.fromEntries(
      await Promise.all(
        contexts.map(async ({ projectId }) => {
          const repository = repositoryOfOrigin(
            projects.get(projectId) ?? null,
          );
          const items: ProjectDetailsItem[] = [];

          if (
            repository &&
            (await argo.queries
              .read(needsAccess({ projectId, repository }), { projectId })
              .catch(() => false))
          ) {
            items.push({
              title: 'GitHub access required',
              value: repository.split('/')[0],
              action: { openAccounts: true },
            });
          }

          return [projectId, items] as const;
        }),
      ),
    );
  });
}
