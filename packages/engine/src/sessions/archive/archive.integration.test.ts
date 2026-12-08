import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import type { ResumeSessionRequest } from '@agentclientprotocol/sdk/unstable';
import { listBranches, sessionBranch } from '@repo/git';
import { assert, describe, expect, it } from 'vitest';
import { startAcpEngine } from '#mocks/acp-engine';
import { waitForAcpSessionIdle } from '#mocks/acp-feed';
import { archiveProjectPath, promptedArchiveSession } from '#mocks/archive';
import { closeTestSession } from '#mocks/close-session';
import { startEngineTestHost } from '#mocks/engine';
import { requireScriptedProcessAt } from '#mocks/scripted-agent';

const prompt = [{ type: 'text' as const, text: 'Keep this Session' }];

const archiveUndoMs = 1500;

describe('Session archive through the composed Engine', () => {
  it.each(['remove', 'undo'] as const)(
    'keeps the branch and handles %s during the Undo window',
    async (action) => {
      const host = await startAcpEngine({ steps: [], archiveUndoMs });
      const created = await promptedArchiveSession(host);
      writeFileSync(join(created.path, 'unsaved.txt'), 'uncommitted work');

      const { checkoutConfirmation } = await host.caller.session.archive({
        sessionId: created.sessionId,
      });

      expect(checkoutConfirmation).toMatchObject({
        reason: expect.stringContaining('uncommitted'),
      });
      assert(checkoutConfirmation);
      await host.caller.session.archive({
        sessionId: created.sessionId,
        checkoutApproval: checkoutConfirmation.fingerprint,
      });
      expect(existsSync(created.path)).toBe(true);
      expect(
        (await host.caller.session.list({ archived: true })).sessions,
      ).toMatchObject([{ sessionId: created.sessionId }]);
      await expect(
        host.caller.session.prompt({ sessionId: created.sessionId, prompt }),
      ).rejects.toMatchObject({ code: 'CONFLICT' });

      const closing = closeTestSession(host, {
        sessionId: created.sessionId,
      }).then(
        () => 'closed',
        () => 'rejected',
      );

      await setTimeout(archiveUndoMs - 200);
      expect(existsSync(created.path)).toBe(true);

      if (action === 'undo')
        await host.caller.session.unarchive({ sessionId: created.sessionId });
      expect(await closing).toBe('closed');
      expect(existsSync(created.path)).toBe(action === 'undo');
      expect(
        (await host.caller.session.list({ archived: action === 'remove' }))
          .sessions,
      ).toMatchObject([{ sessionId: created.sessionId }]);
      const projectPath = archiveProjectPath(host);
      expect((await listBranches(projectPath)).branches).toContain(
        sessionBranch(created.sessionId),
      );
      await expect(
        host.caller.session.unarchive({ sessionId: created.sessionId }),
      ).rejects.toMatchObject({ code: 'CONFLICT' });
      expect(requireScriptedProcessAt(host.agent.processes).terminations).toBe(
        1,
      );

      if (action === 'undo') {
        await host.caller.session.prompt({
          sessionId: created.sessionId,
          prompt,
        });
        await waitForAcpSessionIdle(host, created.sessionId);
      }
    },
    15000,
  );

  it('archives a closed Session without launching its Agent and finishes interrupted cleanup after Engine restart', async () => {
    const resumes: ResumeSessionRequest[] = [];

    const host = await startAcpEngine({
      steps: [],
      responses: { 'session/resume': [{ requests: resumes }] },
    });

    const created = await promptedArchiveSession(host);
    await closeTestSession(host, { sessionId: created.sessionId });
    await host.caller.session.archive({ sessionId: created.sessionId });
    expect(resumes).toEqual([]);
    expect(host.agent.processes).toHaveLength(1);
    expect(requireScriptedProcessAt(host.agent.processes).terminations).toBe(1);
    const projectPath = archiveProjectPath(host);
    await host.stop();
    expect(existsSync(created.path)).toBe(true);
    const restarted = await startEngineTestHost({ home: host.home });
    await expect.poll(() => existsSync(created.path)).toBe(false);
    expect((await listBranches(projectPath)).branches).toContain(
      sessionBranch(created.sessionId),
    );
    await expect(
      restarted.caller.session.unarchive({ sessionId: created.sessionId }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
    await expect(
      restarted.caller.session.prompt({ sessionId: created.sessionId, prompt }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
    await restarted.stop();
  });
});
