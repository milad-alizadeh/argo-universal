import { createHash } from 'node:crypto';
import { stat } from 'node:fs/promises';
import { basename } from 'node:path';
import {
  ProjectCheckoutChoice,
  ProjectInfo,
  type ProjectsListOutput,
  type ProjectsBranchesInput,
} from '@repo/contracts';
import type { Database } from '@repo/db';
import { project } from '@repo/db/schema';
import {
  listBranches,
  readOriginHost,
  readRepository,
  resolveWorktreeBaseBranch,
  type Repository,
} from '@repo/git';
import type { createRejectionCounter } from '@repo/machine-log';
import { TRPCError } from '@trpc/server';
import { eq } from 'drizzle-orm';
import { notifyProjectChanges } from './changes';
import { listedProject } from './listed-project';

// One git common directory is one Project, whichever of its checkouts registered it.
function readProjectIdentity(
  database: Database,
  repository: Repository,
): string {
  const existing = database
    .select()
    .from(project)
    .where(eq(project.path, repository.mainCheckout))
    .get();

  return (
    existing?.id ??
    createHash('sha256').update(repository.commonDirectory).digest('hex')
  );
}

function storeProject(database: Database, repository: Repository): string {
  const id = readProjectIdentity(database, repository);
  const { mainCheckout } = repository;
  const metadata = { path: mainCheckout, name: basename(mainCheckout) };

  // Adding a removed Project's folder again lists it once more, with its archived Sessions.
  database
    .insert(project)
    .values({ id, ...metadata })
    .onConflictDoUpdate({
      target: project.id,
      set: { ...metadata, removedAt: null },
    })
    .run();

  return id;
}

export async function seedProject(
  database: Database,
  path: string,
): Promise<string> {
  const id = storeProject(database, await readRepository(path));

  notifyProjectChanges(database);

  return id;
}

async function readDefaultCheckoutChoice(
  projectPath: string,
): Promise<ProjectCheckoutChoice> {
  const { currentBranch } = await listBranches(projectPath);

  return currentBranch === null
    ? { type: 'main' }
    : { type: 'worktree', baseBranch: currentBranch };
}

// A saved base branch that Git no longer has gives way to the one a new worktree would start from instead.
async function readStoredCheckoutChoice(
  projectPath: string,
  stored: NonNullable<StoredProject['checkoutChoice']>,
): Promise<NonNullable<StoredProject['checkoutChoice']>> {
  const choice = ProjectCheckoutChoice.safeParse(stored);

  if (!choice.success || choice.data.type !== 'worktree') return stored;

  const saved = choice.data.baseBranch;

  // A folder Git cannot read keeps its saved choice rather than failing the list, as its remote host does.
  const baseBranch = await resolveWorktreeBaseBranch(projectPath, saved).catch(
    (): string => saved,
  );

  return { type: 'worktree', baseBranch };
}

export function readStoredProjectById(
  database: Database,
  projectId: ProjectsBranchesInput['projectId'],
): StoredProject {
  const stored = database
    .select()
    .from(project)
    .where(eq(project.id, projectId))
    .get();

  if (stored) return stored;
  throw new TRPCError({
    code: 'NOT_FOUND',
    message: `No Project ${projectId}`,
  });
}

export function requireListedProject(
  database: Database,
  projectId: ProjectsBranchesInput['projectId'],
): StoredProject {
  const stored = readStoredProjectById(database, projectId);

  if (stored.removedAt === null) return stored;
  throw new TRPCError({
    code: 'NOT_FOUND',
    message: `Project ${projectId} was removed`,
  });
}

// The folder of a Project that takes new work: a new Session or a new Schedule.
export const readListedProjectPath = (
  database: Database,
  projectId: ProjectsBranchesInput['projectId'],
): string => requireListedProject(database, projectId).path;

export const readProjectPath = (
  database: Database,
  projectId: ProjectsBranchesInput['projectId'],
): string => readStoredProjectById(database, projectId).path;

const hostNames = new Map([
  ['github.com', 'GitHub'],
  ['gitlab.com', 'GitLab'],
  ['bitbucket.org', 'Bitbucket'],
]);

// A failed remote read leaves this Project without one rather than failing the list.
const readRemoteHost = (projectPath: string): Promise<string | null> =>
  readOriginHost(projectPath).then(
    (host): string | null =>
      host === null ? null : (hostNames.get(host) ?? host),
    (): null => null,
  );

export const isFolder = (path: string): Promise<boolean> =>
  stat(path).then(
    (found): boolean => found.isDirectory(),
    (): boolean => false,
  );

type Rejections = Pick<ReturnType<typeof createRejectionCounter>, 'report'>;

type StoredProject = typeof project.$inferSelect;

// The stored choice stays unchecked until the Project's shape is parsed.
type ProjectDetail = Pick<ProjectInfo, 'remoteHost' | 'folderExists'> & {
  checkoutChoice: NonNullable<StoredProject['checkoutChoice']>;
};

// A Project whose folder is gone keeps its stored choice and reads nothing from Git.
const readFolderCheckoutChoice = (
  path: string,
  checkoutChoice: StoredProject['checkoutChoice'],
): Promise<NonNullable<StoredProject['checkoutChoice']>> =>
  checkoutChoice
    ? readStoredCheckoutChoice(path, checkoutChoice)
    : readDefaultCheckoutChoice(path);

async function readProjectDetail({
  path,
  checkoutChoice,
}: Pick<StoredProject, 'path' | 'checkoutChoice'>): Promise<ProjectDetail> {
  if (!(await isFolder(path)))
    return {
      checkoutChoice: checkoutChoice ?? { type: 'main' },
      remoteHost: null,
      folderExists: false,
    };

  const [choice, remoteHost] = await Promise.all([
    readFolderCheckoutChoice(path, checkoutChoice),
    readRemoteHost(path),
  ]);

  return { checkoutChoice: choice, remoteHost, folderExists: true };
}

// The Checkout a new Session takes when its start names none: the one the Project's list shows.
export async function readProjectCheckoutChoice(
  database: Database,
  projectId: ProjectsBranchesInput['projectId'],
): Promise<ProjectCheckoutChoice> {
  const { path, checkoutChoice } = requireListedProject(database, projectId);

  return ProjectCheckoutChoice.parse(
    (await isFolder(path))
      ? await readFolderCheckoutChoice(path, checkoutChoice)
      : (checkoutChoice ?? { type: 'main' }),
  );
}

export async function readStoredProject(
  { removedAt: _removedAt, ...storedProject }: StoredProject,
  rejections: Rejections,
): Promise<ProjectInfo> {
  const detail = await readProjectDetail(storedProject);
  const result = ProjectInfo.safeParse({ ...storedProject, ...detail });

  if (!result.success) {
    rejections.report('rejected shape', result.error);
    throw result.error;
  }

  return result.data;
}

export function readProjects(
  database: Database,
  rejections: Rejections,
): Promise<ProjectsListOutput> {
  return Promise.all(
    database
      .select()
      .from(project)
      .where(listedProject)
      .all()
      .map((storedProject): Promise<ProjectInfo> =>
        readStoredProject(storedProject, rejections),
      ),
  );
}

// Every listed Project's folder: what any Plugin may read (ADR-0030).
export const readProjectPaths = (database: Database): string[] =>
  database
    .select({ path: project.path })
    .from(project)
    .where(listedProject)
    .all()
    .map(({ path }) => path);
