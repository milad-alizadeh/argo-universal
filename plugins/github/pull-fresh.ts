import type { Fresh } from './pull-automations';
import type { LinkRead } from './pull-changes';
import { sameLink } from './pull-kept';
import { settled } from './pull-settled';
import type { PullLink } from './pull-store';

// The pull request one record is about, read fresh alone; one that is no longer attached has none and is not read.
export async function freshOf(
  { pulls }: Pick<Fresh, 'pulls'>,
  link: PullLink,
): Promise<LinkRead | undefined> {
  const attached = async (): Promise<LinkRead | undefined> =>
    (await pulls.known([link.sessionId])).find((read) =>
      sameLink(read.link, link),
    );

  const before = await attached();

  if (!before) return undefined;

  await pulls.read([before.link]);

  return attached();
}

/*
 * The Session's pull requests with the one named and every other that can still be Open read fresh first. A Merged one
 * with no Check running is not asked again, so a Session with many old pull requests costs one read; a Closed one is,
 * since GitHub can reopen it and an archive must never leave an Open pull request behind.
 */
export async function freshUnsettled(
  { pulls }: Pick<Fresh, 'pulls'>,
  link: PullLink,
): Promise<LinkRead[]> {
  const kept = await pulls.known([link.sessionId]);

  const due = kept.filter(
    (read) =>
      sameLink(read.link, link) ||
      !(settled(read) && read.pull.data?.stage === 'merged'),
  );

  await pulls.read(due.map((read) => read.link));

  return pulls.known([link.sessionId]);
}
