import { existsSync } from 'node:fs';
import type {
  NewSessionRequest,
  ResumeSessionRequest,
} from '@agentclientprotocol/sdk';
import { project, session } from '@repo/db/schema';
import { gitIn } from '@repo/git/test-git';
import { eq } from 'drizzle-orm';
import { expect, it } from 'vitest';
import { emptySessionInput, startAcpEngine } from '#mocks/acp-engine';

type Host = Awaited<ReturnType<typeof startAcpEngine>>;

type Located = { path: string; branch: string | null; project: string };

const locate = (host: Host, sessionId: string): Located => {
  const row = host.database
    .select({
      path: session.checkoutPath,
      branch: session.checkoutBranch,
      project: project.path,
    })
    .from(session)
    .innerJoin(project, eq(project.id, session.projectId))
    .where(eq(session.id, sessionId))
    .get();

  if (!row) throw new Error('No stored Session');

  return row;
};

// A worktree removed behind the Server's back, as `git worktree remove --force` does.
const removeWorktreeBehindServer = async ({
  path,
  project: projectPath,
}: Located): Promise<void> => {
  await gitIn(projectPath)('worktree', 'remove', '--force', path);
};

it('re-creates a Session worktree that is gone from its branch before launching the Agent', async () => {
  const first = await startAcpEngine({ steps: [] });

  const { sessionId } = await first.caller.session.new({
    ...emptySessionInput,
    checkout: { type: 'worktree', baseBranch: 'main' },
    prompt: [{ type: 'text', text: 'Start' }],
  });

  const located = locate(first, sessionId);
  const { path, branch } = located;
  await first.stop();
  await removeWorktreeBehindServer(located);
  expect(existsSync(path)).toBe(false);

  const opened: Array<NewSessionRequest | ResumeSessionRequest> = [];

  const second = await startAcpEngine({
    steps: [],
    restartOver: first.home,
    responses: {
      'session/new': [{ requests: opened }],
      'session/resume': [{ requests: opened }],
    },
  });

  await second.caller.session.open({ sessionId });

  expect({
    cwd: opened.at(0)?.cwd,
    exists: existsSync(path),
    branch: (await gitIn(path)('branch', '--show-current')).trim(),
  }).toEqual({ cwd: path, exists: true, branch });
});
