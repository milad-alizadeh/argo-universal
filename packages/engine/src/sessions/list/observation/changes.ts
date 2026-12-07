import type { SessionCounts, SessionListUpdate } from '@repo/contracts';
import type { SessionListState } from './machine';

type Listed = { row: SessionListState[number]; json: string };

/*
 * A row the list kept from the last read is the same object, so it is unchanged without being written out again.
 * Only a row read again is compared by its JSON, because reading it again may still give the same row.
 */
export function selectSessionChanges(): (
  state: SessionListState,
) => SessionListUpdate[] {
  let previous = new Map<string, Listed>();

  return (state): SessionListUpdate[] => {
    const next = listedRows(state, previous);
    const changed = changedSessions(state, previous, next);

    changed.push(...removedSessions(previous, next));
    previous = next;

    return changed;
  };
}

function listedRows(
  state: SessionListState,
  previous: Map<string, Listed>,
): Map<string, Listed> {
  return new Map(
    state.map((row): [string, Listed] => [
      row.information.sessionId,
      listed(row, previous.get(row.information.sessionId)),
    ]),
  );
}

/*
 * A running Session's row is read again each time its Feed is written, which moves `updatedAt` about once a second while
 * nothing a list shows has changed. Publishing those woke every App's list once a second per running Session,
 * so the comparison leaves the write time out; a row that does change still carries its latest one.
 */
const listedFacts = ({
  updatedAt: _written,
  ...facts
}: SessionListState[number]['information']): object => facts;

function listed(row: SessionListState[number], before?: Listed): Listed {
  return before?.row === row
    ? before
    : { row, json: JSON.stringify(listedFacts(row.information)) };
}

function changedSessions(
  rows: SessionListState,
  previous: Map<string, Listed>,
  next: Map<string, Listed>,
): SessionListUpdate[] {
  return rows
    .filter((row): boolean => isChanged(row, previous, next))
    .map((row): SessionListUpdate => ({
      type: 'changed',
      session: row.information,
    }));
}

function isChanged(
  row: SessionListState[number],
  previous: Map<string, Listed>,
  next: Map<string, Listed>,
): boolean {
  const { sessionId } = row.information;

  return previous.get(sessionId)?.json !== next.get(sessionId)?.json;
}

export function selectSessionCounts(): (
  rows: SessionListState,
) => SessionCounts[] {
  let previous = '';

  return (rows): SessionCounts[] => {
    const counts = countActiveSessions(rows);
    const serialized = JSON.stringify(counts);

    if (serialized === previous) return [];
    previous = serialized;

    return [counts];
  };
}

function countActiveSessions(rows: SessionListState): SessionCounts {
  const active = rows.filter(
    (row): boolean => row.information.archivedAt === null,
  );

  const needAttention = active.filter(
    (row): boolean =>
      row.information.status === 'needs_input' ||
      row.information.status === 'unread',
  );

  return {
    attention: needAttention.length,
    // Scheduled lists these, and Sessions hides them (`matchesTaskSessions`).
    scheduledAttention: needAttention.filter(
      (row): boolean => !!row.information.taskSessionId,
    ).length,
    running: active.filter((row): boolean => row.running).length,
  };
}

function removedSessions(
  previous: Map<string, Listed>,
  next: Map<string, Listed>,
): SessionListUpdate[] {
  return [...previous.keys()].flatMap((sessionId): SessionListUpdate[] =>
    next.has(sessionId) ? [] : [{ type: 'removed', sessionId }],
  );
}
