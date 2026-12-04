import type { Argo, LoaderInput } from '@argo/plugin-kit';
import type { IssueDeps } from './issue-deps';
import { issuePath } from './issue-paths';
import { readTogether, type Together } from './issue-summary-reads';
import { registerLinkMarks } from './link-marks';
import { barItems, rowItems, type Linked, type PathOf } from './session-items';
import type { IssueLink } from './tracker-storage';

const sessionRowSlot = 'argo/session/row/v1';

const sessionBarSlot = 'argo/session/bar/v1';

type Request = Readonly<{
  contexts: readonly Readonly<{ sessionId: string }>[];
}>;

type ToItems = (
  entries: Linked[],
) => ReturnType<typeof rowItems> | ReturnType<typeof barItems>;

/*
 * The Issue tracker's fills show attached Issues on Session rows and in the Session bar (ADR-0035).
 * When an attach or detach Operation completes, Argo asks the open Slots again (ADR-0060).
 */
export function registerSessionFills(api: Argo, deps: IssueDeps): void {
  const summaries = readTogether(deps);

  registerItems(api, { deps, summaries });
  registerLinkMarks(api, deps, summaries);
  api.pages.define('/session-issues', {
    load: (input) => refreshProject(deps, input),
    render: () => null,
  });
}

async function refreshProject(
  deps: IssueDeps,
  { context: { projectId }, read }: LoaderInput,
): Promise<null> {
  if (projectId)
    await readTogether({ ...deps, readQuery: read })(
      await deps.storage.projectIssues(projectId),
    );

  return null;
}

type Fills = Omit<Answering, 'toItems'>;

function registerItems(api: Argo, fills: Fills): void {
  const answer =
    (toItems: ToItems): SlotProvider =>
    (request) =>
      answerSessions({ ...fills, toItems }, request);

  api.slots.register(
    sessionRowSlot,
    answer((e) => rowItems(pathOf, e)),
  );
  api.slots.register(
    sessionBarSlot,
    answer((e) => barItems(pathOf, e)),
  );
}

type SlotProvider = (request: Request) => Promise<Answered>;

type Answered = Record<string, ReturnType<ToItems>>;

const pathOf: PathOf = ({ projectId, number }) => issuePath(projectId, number);

type Answering = {
  deps: IssueDeps;
  summaries: Together;
  toItems: ToItems;
};

// One batched call: each Session asked about that has an Issue, with its items; one without has no key.
async function answerSessions(
  { deps, summaries, toItems }: Answering,
  { contexts }: Request,
): Promise<Answered> {
  const sessionIds = contexts.map(({ sessionId }) => sessionId);
  const links = await deps.storage.sessionLinks(sessionIds);

  const grouped = groupBySession(await withSummaries(summaries, links));

  return Object.fromEntries(
    [...grouped].map(([id, linked]) => [id, toItems(linked)]),
  );
}

const withSummaries = async (
  summaries: Together,
  links: IssueLink[],
): Promise<Linked[]> => {
  const answered = await summaries(links);

  return links.map((link, index) => ({
    link,
    summary: answered[index] ?? null,
  }));
};

function groupBySession(entries: Linked[]): Map<string, Linked[]> {
  const grouped = new Map<string, Linked[]>();

  for (const entry of entries) {
    const key = entry.link.sessionId;

    grouped.set(key, [...(grouped.get(key) ?? []), entry]);
  }

  return grouped;
}
