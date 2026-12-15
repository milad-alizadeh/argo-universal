import { fileURLToPath } from 'node:url';
import { startPluginTest, type PluginTest } from '@argo/plugin-kit/testing';
import { onTestFinished } from 'vitest';
import { fakeEventKit, type FakeEventKit } from './fake-eventkit';

export const agent = { projectId: 'project-1', sessionId: 'session-1' };

export const person = { person: true as const };

export type Journey = { test: PluginTest; eventKit: FakeEventKit };

const directory = fileURLToPath(new URL('..', import.meta.url));

/*
 * The Plugin on a test Server with a fake argo-eventkit: on PATH, in the helper folder the App names to the Server,
 * or nowhere, as on a Server started in a terminal.
 */
type Found = 'path' | 'helpers-folder' | 'nowhere';

export async function start({
  helper = 'path',
}: { helper?: Found } = {}): Promise<Journey> {
  const eventKit = fakeEventKit();

  // As the desktop App names its helper folder to the Supervisor, whose Engine inherits it (ADR-0082).
  if (helper === 'helpers-folder') {
    process.env.ARGO_HELPERS_DIR = eventKit.folder;
    onTestFinished(() => {
      delete process.env.ARGO_HELPERS_DIR;
    });
  }

  const test = await startPluginTest({
    directory,
    pluginId: 'apple-calendar',
    version: '0.0.1',
    ...(helper === 'path' && { path: [eventKit.folder] }),
    projects: [
      { id: agent.projectId, name: 'Calendar tests', originUrl: null },
    ],
    projectPaths: { [agent.projectId]: directory },
    sessions: {
      [agent.sessionId]: {
        projectId: agent.projectId,
        branch: null,
        title: 'Calendar tests',
      },
    },
  });

  onTestFinished(() => test.close());

  return { test, eventKit };
}
