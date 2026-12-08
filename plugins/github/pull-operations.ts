import type { Argo } from '@argo/plugin-kit';
import { changeOf, type ChangeItem } from './pull-change';
import { refreshOf, type ChangesSource, type LinkRead } from './pull-changes';
import {
  checkoutIdentity,
  markedOf,
  type CheckoutIdentity,
} from './pull-checkout';
import { discover, type Checkout, type Discovered } from './pull-discovery';
import { failureMessage } from './pull-known';
import { fetchPull, RepositoryAccessError } from './pull-reads';
import { parseReference, type PullReference } from './pull-reference';
import type { PullLink } from './pull-store';
import type { Pulls } from './pull-sync';
import { sessionInProject, type SessionCaller } from './session-caller';

type ProjectInfo = Awaited<ReturnType<Argo['projects']['list']>>[number];

export type Scope = Pick<Argo, 'projects' | 'sessions' | 'fetch' | 'changed'> &
  Pick<ChangesSource, 'store' | 'records' | 'automations'> &
  Pick<Pulls, 'sync'>;

async function projectOf(
  { projects }: Scope,
  projectId: string,
): Promise<ProjectInfo> {
  const project = (await projects.list()).find(({ id }) => id === projectId);

  if (!project) throw new Error('This Project no longer exists.');

  return project;
}

/*
 * The Project's origin, once the caller's Project exists and the Session belongs to it: an Operation never acts on a
 * Session outside the Project core resolved for the run.
 */
async function checkoutOf(
  scope: Scope,
  caller: SessionCaller,
): Promise<Checkout> {
  const project = await projectOf(scope, caller.projectId);
  const session = await sessionInProject(scope, caller);

  return { originUrl: project.originUrl, branch: session.branch };
}

// The pull request a reference names for the caller's Session, a bare number meaning the Project's own repository.
export async function namedOf(
  scope: Scope,
  reference: string,
  caller: SessionCaller,
): Promise<PullReference> {
  return parseReference(reference, (await checkoutOf(scope, caller)).originUrl);
}

/*
 * Looks for the pull requests of the Session's current branch and stores them, in the repository each one targets.
 * Running it again, or after a branch switch, keeps every earlier association.
 */
export async function discoverFor(
  scope: Scope,
  caller: SessionCaller,
): Promise<Discovered> {
  const checkout = await checkoutOf(scope, caller);

  return discover(
    { ...scope, attachedFirst: (link) => archiveOwnPull(scope, link) },
    checkout,
    caller,
  );
}

// Argo's Turn-end run: it looks only while the Session has no pull request, and otherwise does not ask GitHub.
export async function discoverUnlessAttached(
  scope: Scope,
  caller: SessionCaller,
): Promise<Discovered> {
  if (await isAttached(scope, caller)) return { result: 'attached' };

  return discoverFor(scope, caller);
}

// Whether the Session already has a pull request; Argo's Turn-end run looks only while it has none.
async function isAttached(
  scope: Scope,
  caller: SessionCaller,
): Promise<boolean> {
  await sessionInProject(scope, caller);

  const links = await scope.store.forSessions([caller.sessionId]);

  return links.some((link) => link.projectId === caller.projectId);
}

export type Attached = ReturnType<typeof changeOf>;

/*
 * What an attach names. `again` is set for a person's own attach, and by an Agent only when the person asks for a
 * pull request they detached back (#2470). `own` is set for the Session's Agent, whose pull request it opened.
 */
export type Attaching = { reference: string; again: boolean; own: boolean };

async function attachLink(
  { store }: Scope,
  link: PullLink,
  again: boolean,
): Promise<boolean> {
  if (again) {
    await store.attachAgain(link);

    return false;
  }

  if (await store.detached(link)) throw new Error(detachedRefusal);

  return store.attach(link);
}

/*
 * Auto-archive starts on for a pull request the Session opened, the first time it is attached (ADR-0055); a person
 * who turns it off keeps it off.
 */
export async function archiveOwnPull(
  { automations }: Pick<Scope, 'automations'>,
  link: PullLink,
): Promise<void> {
  await automations.archive.set(link, true);
}

const detachedRefusal =
  'This pull request was detached from this Session. Attach it again only when the person asks, with again: true.';

/*
 * Associates the calling Session with the pull request a reference names. GitHub is asked first, so a pull request
 * that does not exist, or that the Project's Account cannot see, is refused and nothing is stored. The association
 * is kept under the repository GitHub reports, so a renamed or differently cased reference is the same one.
 */
export async function attach(
  scope: Scope,
  { reference, again, own }: Attaching,
  caller: SessionCaller,
): Promise<Attached> {
  const named = await namedOf(scope, reference, caller);

  const pull = await fetchPull(scope.fetch, { ...named, ...caller }).catch(
    (cause: unknown) => {
      if (cause instanceof RepositoryAccessError)
        throw new RepositoryAccessError(
          `Could not attach ${named.repository}#${named.number}. ${cause.message}`,
        );
      throw cause;
    },
  );

  const link = { ...caller, repository: pull.repository, number: pull.number };

  if ((await attachLink(scope, link, again)) && own)
    await archiveOwnPull(scope, link);
  // The pull request and its Checks are kept before the answer, so every surface shows it at once.
  await scope.sync([caller.sessionId], { link, data: pull });
  scope.changed();

  return changeOf(pull);
}

/*
 * Removes the calling Session's association with the pull request a reference names, and nothing else: its other
 * associations stay. GitHub is not asked, so a pull request that is gone can still be detached, and detaching one that
 * is not attached changes nothing.
 */
export async function detach(
  scope: Scope,
  reference: string,
  caller: SessionCaller,
): Promise<{ repository: string; number: number }> {
  const named = await namedOf(scope, reference, caller);

  const link = { ...named, ...caller };

  await scope.store.detach(link);

  for (const automation of Object.values(scope.automations))
    await automation.forget(link);

  await scope.records.forget(link);
  scope.changed();

  return named;
}

// A read pull request, or the reason it could not be read, as an Agent sees it.
export type Listed =
  | ChangeItem
  | { repository: string; number: number; error: string };

const markedListed = (entry: Listed, checkout: CheckoutIdentity): Listed =>
  'error' in entry ? entry : markedOf(entry, checkout);

const described = (read: LinkRead): Listed =>
  read.pull.data
    ? changeOf(read.pull.data, refreshOf(read))
    : {
        repository: read.link.repository,
        number: read.link.number,
        error: failureMessage(read.pull),
      };

/*
 * The Session's pull requests, read from GitHub now and then from the record every surface reads: each as GitHub
 * reports it, one that could not be refreshed marked stale with what was last known, and one never read with why,
 * never silently left out.
 */
export async function list(
  pulls: Pulls,
  scope: Pick<Scope, 'projects' | 'sessions'>,
  caller: SessionCaller,
): Promise<{ changes: Listed[] }> {
  const checkout = await checkoutIdentity(scope, caller);
  await pulls.sync([caller.sessionId]);

  const reads = await pulls.known([caller.sessionId]);

  return {
    changes: reads.map(described).map((entry) => markedListed(entry, checkout)),
  };
}
