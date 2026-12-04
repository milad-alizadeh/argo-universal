import { expect, it } from 'vitest';
import { startAcpEngine } from '#mocks/acp-engine';
import { operationCaller } from '#mocks/operations';

it('refuses to run a Session Operation locally when its paired Server is unavailable', async () => {
  const home = await startAcpEngine();
  const cli = await operationCaller(home);

  await expect(
    cli.operations.run.mutate({
      id: 'session.list',
      params: { projectId: 'project-1', server: 'unavailable-server' },
    }),
  ).rejects.toThrow('Paired Server is unavailable');
});
