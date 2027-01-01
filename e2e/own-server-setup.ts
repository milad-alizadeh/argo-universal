import { cp, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { AppFixtureAgents } from '@repo/mocks/agent/app-fixtures';
import { initTestRepository } from '@repo/mocks/git/test-repository';
import { offlineRegistry } from '@repo/mocks/registry/catalog';
import { scriptedRegistry } from '@repo/mocks/registry/scripted';
import { installGitHubPlugins, writeGitHubFixture } from './github-pulls';

export type InitialServerOptions = {
  noProjects?: boolean;
  registryOffline?: boolean;
  // The real GitHub Plugin, over a fixture GitHub holding four Open pull requests (github-pulls.ts).
  githubPulls?: boolean;
  // The Server watches Plugin sources, so it lists every Plugin as dev and Draft pages show their bar (ADR-0057).
  devPlugins?: boolean;
  // A fixture answers in Sentry's place, for a scenario that connects it.
  mcpSentry?: boolean;
  // A registry to serve in place of the scripted Agents. It is on disk before the Engine starts, so the Engine's first read sees it.
  registry?: ReturnType<typeof scriptedRegistry>;
};

export type ServerPaths = {
  directory: string;
  // initTestRepository makes the Server's one Project here.
  projectPath: string;
  // The Agents append the ACP requests e2e steps check here, one JSON line each.
  requestLogPath: string;
  home: string;
  registryPath: string;
  installationPath: string;
  // Where a scenario writes the fixture GitHub; the Engine starts it only when the file is there.
  githubPath: string;
  // A file here makes the Engine watch Plugins, which lists them as dev.
  devPluginsPath: string;
  // A file here makes the Engine reach a fixture in Sentry's place.
  mcpSentryPath: string;
};

export function serverPaths(directory: string): ServerPaths {
  return {
    directory,
    projectPath: path.join(directory, 'project'),
    requestLogPath: path.join(directory, 'agent-requests.jsonl'),
    home: path.join(directory, 'server-home'),
    registryPath: path.join(directory, 'registry.json'),
    installationPath: path.join(directory, 'installation.json'),
    githubPath: path.join(directory, 'github-fixture.json'),
    devPluginsPath: path.join(directory, 'dev-plugins'),
    mcpSentryPath: path.join(directory, 'mcp-sentry'),
  };
}

type ServerFiles = Pick<ServerPaths, 'projectPath' | 'requestLogPath'>;

// The files App steps read beside the Server.
export function serverFiles(directory: string): ServerFiles {
  const { projectPath, requestLogPath } = serverPaths(directory);

  return { projectPath, requestLogPath };
}

// The external Agent and Registry fixtures, for an Engine started alone or by a Supervisor.
export function fixtureEnvironment(
  paths: ServerPaths,
  agents: AppFixtureAgents,
): NodeJS.ProcessEnv {
  return {
    ARGO_PROJECT_PATH: paths.projectPath,
    ARGO_E2E_AGENTS: JSON.stringify(agents),
    ARGO_E2E_REGISTRY_PATH: paths.registryPath,
    ARGO_E2E_INSTALLATION_PATH: paths.installationPath,
    ARGO_E2E_GITHUB: paths.githubPath,
    ARGO_E2E_DEV_PLUGINS: paths.devPluginsPath,
    ARGO_E2E_MCP_SENTRY: paths.mcpSentryPath,
    ARGO_E2E_REQUEST_LOG: paths.requestLogPath,
  };
}

async function writeRegistry(
  paths: ServerPaths,
  agents: AppFixtureAgents,
  initial: InitialServerOptions,
): Promise<void> {
  const registry =
    initial.registry ??
    (initial.registryOffline
      ? offlineRegistry
      : scriptedRegistry(agents, {
          ARGO_E2E_REQUEST_LOG: paths.requestLogPath,
        }));

  await writeFile(paths.registryPath, JSON.stringify(registry));
}

export async function prepareServer(
  directory: string,
  agents: AppFixtureAgents,
  initial: InitialServerOptions,
): Promise<ServerPaths> {
  const paths = serverPaths(directory);
  await mkdir(directory, { recursive: true });
  await writeRegistry(paths, agents, initial);
  await writeInstallation(paths.installationPath);
  await initTestRepository(paths.projectPath, false);
  await installPlugins(paths.home);
  await prepareGitHub(paths, initial);

  if (initial.devPlugins) await writeFile(paths.devPluginsPath, 'dev');

  if (initial.mcpSentry) await writeFile(paths.mcpSentryPath, 'sentry');

  return paths;
}

// A scenario tagged @github-pulls gets the real GitHub Plugin over a fixture GitHub.
async function prepareGitHub(
  paths: ServerPaths,
  { githubPulls }: InitialServerOptions,
): Promise<void> {
  if (!githubPulls) return;

  await writeGitHubFixture(paths.githubPath);
  await installGitHubPlugins(paths.home);
}

async function installPlugins(home: string): Promise<void> {
  await cp(
    new URL('./mocks/plugins', import.meta.url),
    path.join(home, 'shipped-plugins'),
    { recursive: true },
  );
}

async function writeInstallation(path: string): Promise<void> {
  await writeFile(path, JSON.stringify({ outcome: 'success', released: true }));
}
