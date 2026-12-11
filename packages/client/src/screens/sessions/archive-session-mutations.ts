import type { SessionUnarchiveOutput } from '@repo/contracts';

type ScheduleTarget = NonNullable<
  SessionUnarchiveOutput['resumableSchedules']
>[number];

// What archiving needs from the screen: the list's cache, the Server's `session.archive` and `session.unarchive`, and the toasts.
export interface ArchivePort {
  // The rows leave every cached list at once, before the Server answers.
  dropRows: (ids: readonly string[]) => void;
  archive: (sessionId: string, checkoutApproval?: string) => Promise<void>;
  unarchive: (sessionId: string) => Promise<SessionUnarchiveOutput>;
  resume: (schedule: ScheduleTarget) => Promise<void>;
  offerResume: (count: number, resume: () => void) => void;
  // Once the Server has answered, the list reloads without the rows, or with them again.
  refresh: () => Promise<void>;
  // The archived toast with Undo: desktop and the web only.
  announce: (title: string, undo: () => void) => void;
  // A failure says so in an error toast, under the Server's own words.
  fail: (title: string, cause: unknown) => void;
}

export interface ArchiveOptions {
  // Phones ask first and offer no Undo; desktop and the web archive at once and do.
  offerUndo: boolean;
  onArchived?: () => void;
  approvals?: ReadonlyMap<string, string>;
}

const counted = (count: number, item: 'Session' | 'Schedule'): string =>
  count === 1 ? `the ${item}` : `${count} ${item}s`;

// One id says "Session archived", even from a bulk Archive, so it never reads "1 Sessions archived".
const archivedTitle = (count: number): string =>
  count < 2 ? 'Session archived' : `${count} Sessions archived`;

const failedTitle = (
  action: 'archive' | 'restore' | 'unarchive' | 'resume',
  count: number,
): string =>
  `Couldn’t ${action} ${counted(count, action === 'resume' ? 'Schedule' : 'Session')}`;

// A refusal leaves the other items alone and shares one failure toast with any other refusals.
async function sendEach<Item, Result>(
  action: 'archive' | 'restore' | 'unarchive' | 'resume',
  items: readonly Item[],
  calls: { send: (item: Item) => Promise<Result>; fail: ArchivePort['fail'] },
): Promise<Result[]> {
  const results = await Promise.allSettled(
    items.map((item) => calls.send(item)),
  );

  const failed = results.filter((result) => result.status === 'rejected');
  const [first] = failed;

  if (first) calls.fail(failedTitle(action, failed.length), first.reason);

  return results.flatMap((result) =>
    result.status === 'fulfilled' ? [result.value] : [],
  );
}

async function restore(
  port: ArchivePort,
  archived: readonly string[],
  action: 'restore' | 'unarchive' = 'restore',
): Promise<boolean> {
  const restored = await sendEach(action, archived, {
    send: port.unarchive,
    fail: port.fail,
  });

  const schedules = restored.flatMap(
    ({ resumableSchedules }) => resumableSchedules ?? [],
  );

  if (schedules.length) {
    port.offerResume(schedules.length, () => {
      void sendEach('resume', schedules, {
        send: port.resume,
        fail: port.fail,
      });
    });
  }

  await port.refresh();

  return restored.length === archived.length;
}

export function unarchiveSessions(
  port: ArchivePort,
  ids: readonly string[],
): Promise<boolean> {
  return restore(port, ids, 'unarchive');
}

// The archived toast on desktop and the web, and the caller told once the Sessions are sent.
function announceArchived(
  port: ArchivePort,
  archived: readonly string[],
  { offerUndo, onArchived }: ArchiveOptions,
): void {
  if (offerUndo) {
    const undo = (): void => void restore(port, archived);

    port.announce(archivedTitle(archived.length), undo);
  }

  onArchived?.();
}

/*
 * Archive the Sessions: the rows leave the list, `session.archive` goes out once per id, and whatever the Server says the list reloads once from it.
 */
export function archiveSessions(
  port: ArchivePort,
  ids: readonly string[],
  options: ArchiveOptions,
): void {
  if (ids.length === 0) return;

  port.dropRows(ids);

  const archived = sendEach('archive', ids, {
    send: async (id) => {
      await port.archive(id, options.approvals?.get(id));

      return id;
    },
    fail: port.fail,
  });

  void archived.then((confirmed) =>
    refreshAfterArchive(port, confirmed, options),
  );
}

function refreshAfterArchive(
  port: ArchivePort,
  confirmed: string[],
  options: ArchiveOptions,
): Promise<void> {
  if (confirmed.length > 0) announceArchived(port, confirmed, options);

  return port.refresh();
}
