import {
  Button,
  Screen,
  Stack,
  Text,
  type Argo,
  type ProjectDetailsItem,
} from '@argo/plugin-kit';
import { call, githubHost, isRateLimit } from './pull-reads';
import { repositoryOfOrigin } from './pull-reference';

const accessPath = '/repository-access';

const forbiddenStatus = 403;

const notFoundStatus = 404;

async function accessRows(
  fetch: Argo['fetch'],
  projectId: string,
  repository: string,
): Promise<ProjectDetailsItem[]> {
  const reply = await fetch(...call(`/repos/${repository}`, projectId));

  if (!reply || isRateLimit(reply)) return [];

  if (reply.status !== forbiddenStatus && reply.status !== notFoundStatus)
    return [];

  return [
    {
      title:
        reply.status === forbiddenStatus
          ? 'GitHub access required'
          : 'Check GitHub access',
      value: repository.split('/')[0],
      action: { path: accessPath },
    },
  ];
}

export function registerProjectAccess(argo: Argo): void {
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

          const items = repository
            ? await accessRows(argo.fetch, projectId, repository).catch(
                () => [],
              )
            : [];

          return [projectId, items] as const;
        }),
      ),
    );
  });

  argo.pages.define(accessPath, {
    load: async ({ context }) => {
      const project = (await argo.projects.list()).find(
        ({ id }) => id === context.projectId,
      );

      const repository = repositoryOfOrigin(project?.originUrl ?? null);
      const account = await argo.accounts.get(githubHost);

      return { repository, accountId: account?.id ?? null };
    },
    render: ({ repository, accountId }) => (
      <Screen title="GitHub access">
        <Stack direction="column" gap={3}>
          <Text>
            {repository
              ? `The Project’s GitHub Account could not read ${repository}. Check the repository and review the Account’s access.`
              : 'This Project has no GitHub repository.'}
          </Text>
          {accountId && (
            <Button
              label="Open GitHub Account"
              onPress={{ action: 'openAccount', accountId }}
            />
          )}
        </Stack>
      </Screen>
    ),
  });
}
