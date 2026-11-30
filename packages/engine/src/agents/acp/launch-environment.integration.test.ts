import { execFileSync } from 'node:child_process';
import { processGroupOf } from '@repo/process/group';
import { expect, it } from 'vitest';
import { z } from 'zod';
import { openLoginShellAgent } from '#mocks/acp-shell';

const readProcessId = (sessionId: string): number =>
  Number(sessionId.split(':')[0]);

const parentOf = (pid: number): number =>
  Number(
    execFileSync('/bin/ps', ['-o', 'ppid=', '-p', String(pid)], {
      encoding: 'utf8',
    }).trim(),
  );

const loginEnvironment = z.object({
  PATH: z.string(),
  ARGO_LOGIN_VALUE: z.string(),
  ARGO_MULTILINE: z.string(),
  ARGO_RC_NOISE: z.string().optional(),
  ANTHROPIC_API_KEY: z.string(),
});

const openLoginEnvironment = async (): Promise<{
  environment: z.infer<typeof loginEnvironment>;
  bin: string;
}> => {
  const { lease, bin } = await openLoginShellAgent();

  return {
    environment: loginEnvironment.parse(
      lease.initialization._meta?.['environment'],
    ),
    bin,
  };
};

it('the Agent inherits its Project login-shell PATH', async () => {
  const { environment, bin } = await openLoginEnvironment();

  expect(environment.PATH.split(':')[0]).toBe(bin);
  expect(environment.ARGO_LOGIN_VALUE).toBe('login');
});

it('the login-shell capture keeps multi-line values whole and ignores what rc files print', async () => {
  const { environment } = await openLoginEnvironment();

  expect(environment.ARGO_MULTILINE).toBe('first\nPATH=/injected');
  expect(environment.ARGO_RC_NOISE).toBeUndefined();
});

it('the Registry vendor API key reaches the Agent blank', async () => {
  const { environment } = await openLoginEnvironment();

  expect(environment.ANTHROPIC_API_KEY).toBe('');
});

it('the Agent belongs to its wrapper’s process group', async () => {
  const { lease } = await openLoginShellAgent();
  const pid = readProcessId(lease.sessionId);
  const agentGroup = processGroupOf(pid);
  const engineGroup = processGroupOf(process.pid);

  expect(engineGroup).toBeGreaterThan(0);
  expect(agentGroup).toBeGreaterThan(0);
  expect(agentGroup).toBe(parentOf(pid));
  expect(agentGroup).not.toBe(engineGroup);
});
