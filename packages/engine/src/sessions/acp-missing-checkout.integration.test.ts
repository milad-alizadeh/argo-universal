import { existsSync, rmSync } from 'node:fs';
import type {
  NewSessionRequest,
  ResumeSessionRequest,
} from '@agentclientprotocol/sdk/unstable';
import { project, session } from '@repo/db/schema';
import { gitIn } from '@repo/git/test-git';
import { eq } from 'drizzle-orm';
import { expect, it } from 'vitest';
import { emptySessionInput, startAcpEngine } from '#mocks/acp-engine';

type Host = Awaited<ReturnType<typeof startAcpEngine>>;

type Located = { path: string; branch: string | null; projectPath: string };

const locate = (host: Host, sessionId: string): Located => {
  const row = host.database
    .select({
      path: session.checkoutPath,
      branch: session.checkoutBranch,
      projectPath: project.path,
    })
    .from(session)
    .innerJoin(project, eq(project.id, session.projectId))
    .where(eq(session.id, sessionId))
    .get();

  if (!row) throw new Error('No stored Session');

  return row;
};

// Two ways a worktree goes behind the Server's back: Git forgets it, or only its folder is deleted and Git still lists it.
const removals = {
  'git worktree remove': async ({
    path,
    projectPath,
  }: Located): Promise<void> => {
    await gitIn(projectPath)('worktree', 'remove', '--force', path);
  },
  'deleting the folder': ({ path }: Located): void => {
    rmSync(path, { recursive: true, force: true });
  },
} satisfies Record<string, (located: Located) => Promise<void> | void>;

it.each(Object.entries(removals))(
  'opening a Session whose worktree went by %s re-creates it from its branch',
  async (_, remove) => {
    const first = await startAcpEngine({ steps: [] });

    const { sessionId } = await first.caller.session.new({
      ...emptySessionInput,
      checkout: { type: 'worktree', baseBranch: 'main' },
      prompt: [{ type: 'text', text: 'Start' }],
    });

    const located = locate(first, sessionId);
    await first.stop();
    await remove(located);
    expect(existsSync(located.path)).toBe(false);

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
      exists: existsSync(located.path),
      branch: (await gitIn(located.path)('branch', '--show-current')).trim(),
    }).toEqual({ cwd: located.path, exists: true, branch: located.branch });
  },
);
