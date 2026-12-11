import {
  matchesTaskSessions,
  type SessionInfo,
  type SessionListInput,
  type SessionListOutput,
} from '@repo/contracts';
import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import { jsonCodec } from '../../lib/json-codec';

export type SessionListOrder = 'created' | 'activity';

// Where a row sits in the list: its sort timestamp (`createdAt` for the App, `activityAt` for Operations), then its id.
const createdCursorSchema = jsonCodec(
  z.strictObject({ createdAt: z.int(), sessionId: z.string() }),
);

const activityCursorSchema = jsonCodec(
  z.strictObject({ activityAt: z.int(), sessionId: z.string() }),
);

type Cursor = { at: number; sessionId: string };

type OrderCursor = {
  parse: (decoded: string) => Cursor | undefined;
  readAt: (row: SessionInfo) => number;
  encode: (row: SessionInfo) => string;
};

const orderCursors: Record<SessionListOrder, OrderCursor> = {
  created: {
    parse: (decoded) => {
      const parsed = createdCursorSchema.safeParse(decoded);

      return parsed.success
        ? { at: parsed.data.createdAt, sessionId: parsed.data.sessionId }
        : undefined;
    },
    readAt: (row) => row.createdAt,
    encode: (row) =>
      z.encode(createdCursorSchema, {
        createdAt: row.createdAt,
        sessionId: row.sessionId,
      }),
  },
  activity: {
    parse: (decoded) => {
      const parsed = activityCursorSchema.safeParse(decoded);

      return parsed.success
        ? { at: parsed.data.activityAt, sessionId: parsed.data.sessionId }
        : undefined;
    },
    readAt: (row) => row.activityAt,
    encode: (row) =>
      z.encode(activityCursorSchema, {
        activityAt: row.activityAt,
        sessionId: row.sessionId,
      }),
  },
};

const defaultPageSize = 50;

// Sessions page newest created first for the App, or most recently active first for Agents and the CLI.
export function sessionListPage(
  input: SessionListInput,
  readRows: () => SessionInfo[],
  order: SessionListOrder = 'created',
): SessionListOutput {
  // A malformed cursor is rejected before any row is read.
  const cursor = parseCursor(input.cursor, order);
  const pageSize = input.limit ?? defaultPageSize;

  const matching = readRows()
    .filter(
      (row): boolean =>
        matchesInput(row, input) && afterCursor(row, cursor, order),
    )
    .sort((first, second) =>
      compareCursors(rowCursor(first, order), rowCursor(second, order)),
    );

  const page = matching.slice(0, pageSize);

  return {
    sessions: page,
    nextCursor: nextCursor(matching, page.at(-1), { pageSize, order }),
  };
}

function parseCursor(
  cursor: string | undefined,
  order: SessionListOrder,
): Cursor | undefined {
  if (cursor === undefined) return undefined;

  const decoded = Buffer.from(cursor, 'base64url').toString('utf8');
  const parsed = orderCursors[order].parse(decoded);

  if (parsed) return parsed;

  throw new TRPCError({
    code: 'BAD_REQUEST',
    message: 'Invalid Session list cursor',
  });
}

type Matches = (row: SessionInfo, input: SessionListInput) => boolean;

function matchesInput(row: SessionInfo, input: SessionListInput): boolean {
  return matchers.every((matches) => matches(row, input));
}

function matchesArchived(
  row: SessionInfo,
  { archived }: SessionListInput,
): boolean {
  return (
    archived === 'all' || (row.archivedAt !== null) === (archived ?? false)
  );
}

function matchesProject(row: SessionInfo, input: SessionListInput): boolean {
  return input.projectId === undefined || row.projectId === input.projectId;
}

function matchesSession(
  row: SessionInfo,
  { sessionId }: SessionListInput,
): boolean {
  return sessionId === undefined || row.sessionId === sessionId;
}

function matchesQuery(row: SessionInfo, { query }: SessionListInput): boolean {
  return (
    query === undefined ||
    row.title.toLocaleLowerCase().includes(query.toLocaleLowerCase())
  );
}

const matchers: readonly Matches[] = [
  matchesProject,
  matchesSession,
  matchesArchived,
  matchesQuery,
  matchesTaskSessions,
];

function rowCursor(row: SessionInfo, order: SessionListOrder): Cursor {
  return {
    at: orderCursors[order].readAt(row),
    sessionId: row.sessionId,
  };
}

function afterCursor(
  row: SessionInfo,
  cursor: Cursor | undefined,
  order: SessionListOrder,
): boolean {
  return !cursor || compareCursors(cursor, rowCursor(row, order)) < 0;
}

// Newest first; ties break by `sessionId`, highest first.
function compareCursors(first: Cursor, second: Cursor): number {
  return second.at - first.at || compareIds(first.sessionId, second.sessionId);
}

function compareIds(first: string, second: string): number {
  if (first < second) return 1;

  return first > second ? -1 : 0;
}

function nextCursor(
  rows: SessionInfo[],
  last: SessionInfo | undefined,
  { pageSize, order }: { pageSize: number; order: SessionListOrder },
): string | null {
  if (rows.length <= pageSize || !last) return null;

  return Buffer.from(orderCursors[order].encode(last)).toString('base64url');
}
