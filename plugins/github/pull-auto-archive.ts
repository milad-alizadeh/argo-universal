import type { Argo } from '@argo/plugin-kit';
import { archiveOf, autoArchive } from './pull-archive';
import { createArchiveStore, type ArchiveStore } from './pull-archive-store';
import type { AutoArchive, Offers } from './pull-automations';
import { openedByAnother } from './pull-fix';
import { lowered, sameLink } from './pull-kept';
import { fetchPull } from './pull-reads';
import type { PullLink } from './pull-store';
import { fetchViewer } from './pull-viewer';

// How Auto-archive is offered on each of these Sessions' pull requests: on where it has a record.
async function offersOf(
  archive: ArchiveStore,
  sessionIds: readonly string[],
): Promise<Offers> {
  const links = await archive.forSessions(sessionIds);

  return ({ link }) => archiveOf(links.some((kept) => sameLink(kept, link)));
}

/*
 * On for a pull request the Session opened: Open, and opened by the Project's GitHub Account, as Auto-fix's first enable
 * asks. Discovery calls it once, when it first attaches the pull request, so a person who turns it off keeps it off.
 */
async function enableOpened(
  { fetch, archive }: { fetch: Argo['fetch']; archive: ArchiveStore },
  link: PullLink,
): Promise<void> {
  const [pull, viewer] = await Promise.all([
    fetchPull(fetch, link),
    fetchViewer(fetch, link),
  ]);

  if (pull.stage !== 'open' || !pull.author || !viewer) return;

  if (openedByAnother(pull, viewer)) return;

  await archive.enable(lowered(link));
}

/*
 * Auto-archive (ADR-0055): the Session is archived once the pull request is Merged or Closed and no other attached one
 * is Open. It is a record per pull request, kept until it is turned off, spent or detached. It turns itself on for a
 * pull request the Session opened, and otherwise asks GitHub nothing to be set.
 */
export function createAutoArchive(
  argo: Pick<Argo, 'storage' | 'sessions' | 'fetch'>,
): AutoArchive {
  const archive = createArchiveStore(argo);

  return {
    enableOpened: (link) => enableOpened({ fetch: argo.fetch, archive }, link),
    offers: (sessionIds) => offersOf(archive, sessionIds),
    set: (link, on) =>
      on ? archive.enable(lowered(link)) : archive.disable(lowered(link)),
    watch: (projectId, fresh) =>
      autoArchive({ sessions: argo.sessions, archive }, fresh, projectId),
    forget: (link) => archive.disable(link),
  };
}
