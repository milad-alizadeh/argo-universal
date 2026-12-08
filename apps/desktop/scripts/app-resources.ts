import { execFileSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

const repositoryRoot = path.resolve(import.meta.dirname, '../../..');

const webExport = path.join(repositoryRoot, 'apps/universal-app/dist');

// The CLI starts the Server; the Server loads Argo's own Plugins. Neither needs its development dependencies.
const selection = [
  '--filter-prod',
  '@repo/cli...',
  '--filter-prod',
  './plugins/*...',
];

const manifestFile = 'package.json';

const Projects = z.array(z.object({ path: z.string() }));

// The pnpm that runs `build:app`, which it names to its scripts.
const pnpmPath = (): string => z.string().parse(process.env.npm_execpath);

const pnpm = (args: string[], cwd: string): string =>
  execFileSync(pnpmPath(), args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  });

const projects = (filters: string[]): string[] =>
  Projects.parse(
    JSON.parse(
      pnpm([...filters, 'list', '--depth', '-1', '--json'], repositoryRoot),
    ),
  ).map((project) => path.relative(repositoryRoot, project.path));

const sourceOnly = (source: string): boolean =>
  !['node_modules', '.turbo'].includes(path.basename(source)) &&
  !path.basename(source).startsWith('.env') &&
  !/\.test\.[a-z]+$/.test(source);

function copy(relative: string, runtime: string): void {
  cpSync(path.join(repositoryRoot, relative), path.join(runtime, relative), {
    recursive: true,
    filter: sourceOnly,
  });
}

// Without its scripts, so the install runs none of the repository's own.
function writeRootManifest(runtime: string): void {
  const manifest: object = JSON.parse(
    readFileSync(path.join(repositoryRoot, manifestFile), 'utf8'),
  );

  writeFileSync(
    path.join(runtime, manifestFile),
    JSON.stringify({ ...manifest, scripts: {} }, null, 2),
  );
}

/*
 * The repository's own layout, cut down to what the Server runs: it finds the CLI and Argo's Plugins by their
 * place beside it. pnpm links packages relatively, so the folder moves with the app.
 */
function addRuntime(runtime: string): void {
  mkdirSync(runtime);
  writeRootManifest(runtime);

  for (const file of ['pnpm-workspace.yaml', 'pnpm-lock.yaml', 'patches'])
    copy(file, runtime);

  // The lockfile names every project, so each keeps its manifest; only the selected ones bring their sources.
  for (const project of projects(['--recursive']).filter(Boolean))
    copy(path.join(project, manifestFile), runtime);

  for (const project of projects(selection)) copy(project, runtime);

  // The packages' tsconfig files extend this one, which tsx reads.
  copy('tooling/typescript', runtime);

  pnpm(
    [
      ...selection,
      'install',
      '--prod',
      '--frozen-lockfile',
      '--prefer-offline',
    ],
    runtime,
  );

  /*
   * A development dependency, so the production install links it nowhere. Linked at the root, every package's
   * `extends` finds it by walking up; without it tsx stops the CLI before it starts.
   */
  mkdirSync(path.join(runtime, 'node_modules/@repo'), { recursive: true });
  symlinkSync(
    '../../tooling/typescript',
    path.join(runtime, 'node_modules/@repo/typescript'),
  );
}

// What desktop's main process finds beside its app path: `cli` and `universal-app/dist`.
export function addAppResources(resources: string): void {
  if (!existsSync(path.join(webExport, 'index.html')))
    throw new Error(
      `No web export in ${webExport}. Build it with \`pnpm build:app\`.`,
    );

  cpSync(webExport, path.join(resources, 'universal-app/dist'), {
    recursive: true,
  });
  addRuntime(path.join(resources, 'runtime'));
  symlinkSync('runtime/apps/cli', path.join(resources, 'cli'));
}
