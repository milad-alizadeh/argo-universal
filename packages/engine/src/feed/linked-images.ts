import type { SessionUpdate, ToolCallUpdate } from '@repo/contracts';
import { acpToolCallRowId } from './acp/tools';
import type {
  FeedContext,
  FeedEvent,
  FeedInternalEvent,
} from './feed-machine-types';

type AcpUpdate = Extract<FeedEvent, { type: 'feed.acpUpdate' }>;

type ImageRead = Extract<FeedInternalEvent, { type: 'feed.linkedImageRead' }>;

type Block = ToolCallUpdate['content'][number];

const linkedUri = (block: Block): string | undefined =>
  block.type === 'content' && block.content.type === 'resource_link'
    ? block.content.uri
    : undefined;

const isCompletedRead = (row: SessionUpdate): row is ToolCallUpdate =>
  row.sessionUpdate === 'tool_call_update' &&
  row.kind === 'read' &&
  row.status === 'completed';

/*
 * The files a read that just settled links to instead of returning, as Codex's `view_image` does.
 * The Server reads each one, and an image among them is stored with the row (`withLinkedImage`).
 */
export const settledReadLinks = (
  event: AcpUpdate,
  rows: FeedContext['rows'] | undefined,
): { rowId: string; uris: string[] } | undefined => {
  const { update } = event;

  if (
    update.sessionUpdate !== 'tool_call' &&
    update.sessionUpdate !== 'tool_call_update'
  )
    return undefined;

  const id = acpToolCallRowId(event.acpSessionId, update.toolCallId);
  const row = rows?.[id];

  if (row?.state !== 'settled' || !isCompletedRead(row)) return undefined;

  const uris = [
    ...new Set(row.content.flatMap((block) => linkedUri(block) ?? [])),
  ];

  return uris.length > 0 ? { rowId: row.id, uris } : undefined;
};

// The row with its links to the file turned into the image read from it; none when no block links to it any more.
export const withLinkedImage = (
  row: SessionUpdate | undefined,
  read: Pick<ImageRead, 'uri' | 'image'>,
): ToolCallUpdate | undefined => {
  if (row?.sessionUpdate !== 'tool_call_update') return undefined;

  if (!row.content.some((block) => linkedUri(block) === read.uri))
    return undefined;

  const { blob } = read.image;

  return {
    ...row,
    content: row.content.map((block) =>
      linkedUri(block) === read.uri
        ? {
            type: 'content',
            content: { type: 'image', mimeType: blob.mime, blob },
          }
        : block,
    ),
  };
};

const currentRow = (
  context: FeedContext,
  id: string,
): SessionUpdate | undefined => {
  try {
    return context.rows[id] ?? context.findWrittenRow(id);
  } catch {
    return undefined;
  }
};

// The upsert that shows an image a read linked to in its row, with the Blob written beside it; none when the row is gone.
export const linkedImageChange = (
  context: FeedContext,
  read: ImageRead,
): Extract<FeedEvent, { type: 'feed.change' }> | undefined => {
  const row = withLinkedImage(currentRow(context, read.rowId), read);

  return (
    row && {
      type: 'feed.change',
      change: { type: 'upsert', update: row },
      turnId: row.turnId ?? null,
      blobs: [read.image],
    }
  );
};
