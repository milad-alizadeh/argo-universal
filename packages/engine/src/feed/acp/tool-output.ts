import { createHash } from 'node:crypto';
import { StringDecoder } from 'node:string_decoder';
import type { SessionNotification } from '@agentclientprotocol/sdk/unstable';
import type {
  BlobRef,
  FeedUpdate,
  TextContent,
  ToolCallContent,
} from '@repo/contracts';

type ToolRow = Extract<FeedUpdate, { sessionUpdate: 'tool_call_update' }>;

type ToolUpdate = Extract<
  SessionNotification['update'],
  { sessionUpdate: 'tool_call' | 'tool_call_update' }
>;

type ToolMetadata = NonNullable<NonNullable<ToolRow['_meta']>['argo']>;

type FullOutput = NonNullable<ToolMetadata['fullOutput']>;

type OutputField = keyof FullOutput;

// The whole value of a capped output field, waiting to be stored as a Blob.
export type OutputBlob = { blob: BlobRef; data: Buffer };

type CappedField = { value: unknown; blob?: OutputBlob };

// A tool row with its output previews, and the Blobs that hold the whole output.
interface CappedToolOutput {
  row: ToolRow;
  blobs: OutputBlob[];
}

const previewBytes = 16_384;

const sideBytes = 8_192;

const cutMark = '\n…\n';

const continuationMask = 0xc0;

const continuationBits = 0x80;

// A UTF-8 byte inside a character, never its first.
const isContinuationByte = (byte: number): boolean =>
  (byte & continuationMask) === continuationBits;

const toOutputBlob = (text: string): OutputBlob => {
  const data = Buffer.from(text);
  const blobId = createHash('sha256').update(data).digest('hex');

  return {
    blob: { blobId, mime: 'application/json', bytes: data.length },
    data,
  };
};

// The first and last 8 KB of a text over 16 KB, cut on whole characters.
const capText = (text: string): string | undefined => {
  const bytes = Buffer.from(text);

  if (bytes.length <= previewBytes) return undefined;
  const head = new StringDecoder('utf8').write(bytes.subarray(0, sideBytes));
  const tail = bytes.subarray(-sideBytes);
  const start = tail.findIndex((byte): boolean => !isContinuationByte(byte));

  return `${head}${cutMark}${tail.subarray(start).toString()}`;
};

const withText = (
  block: Extract<ToolCallContent, { type: 'content' }>,
  content: TextContent,
  text: string | undefined,
): ToolCallContent =>
  text === undefined ? block : { ...block, content: { ...content, text } };

const capTerminal = (
  block: Extract<ToolCallContent, { type: 'terminal' }>,
): ToolCallContent => {
  const output = capText(block.output);

  return output === undefined ? block : { ...block, output };
};

const capTextBlock = (
  block: Extract<ToolCallContent, { type: 'content' }>,
): ToolCallContent => {
  if (block.content.type !== 'text') return block;

  return withText(block, block.content, capText(block.content.text));
};

const capContentBlock = (block: ToolCallContent): ToolCallContent =>
  block.type === 'content' ? capTextBlock(block) : block;

const capBlock = (block: ToolCallContent): ToolCallContent =>
  block.type === 'terminal' ? capTerminal(block) : capContentBlock(block);

const capContent = (content: ToolCallContent[]): CappedField => {
  const capped = content.map(capBlock);

  return capped.some((block, index): boolean => block !== content[index])
    ? { value: capped, blob: toOutputBlob(JSON.stringify(content)) }
    : { value: content };
};

const capRawOutput = (rawOutput: ToolRow['rawOutput']): CappedField => {
  const text = JSON.stringify(rawOutput);
  const preview = capText(text);

  return preview === undefined
    ? { value: rawOutput }
    : { value: preview, blob: toOutputBlob(text) };
};

// The output fields this update supplied, each with its preview and Blob.
const capSuppliedFields = (
  row: ToolRow,
  update: ToolUpdate,
  contentSupplied: boolean,
): Partial<Record<OutputField, CappedField>> => ({
  ...(contentSupplied && { content: capContent(row.content) }),
  ...(update.rawOutput != null && { rawOutput: capRawOutput(row.rawOutput) }),
});

const readExtension = (row: ToolRow): ToolMetadata => row._meta?.argo ?? {};

// The Blobs of the fields left out, then the new Blobs of the fields supplied.
const readFullOutput = (
  row: ToolRow,
  capped: Partial<Record<OutputField, CappedField>>,
): FullOutput =>
  Object.fromEntries([
    ...Object.entries(readExtension(row).fullOutput ?? {}).filter(
      ([field]): boolean => !Object.hasOwn(capped, field),
    ),
    ...Object.entries(capped).flatMap(([field, { blob }]) =>
      blob ? [[field, blob.blob] as const] : [],
    ),
  ]);

const withTruncation = (row: ToolRow, fullOutput: FullOutput): ToolRow => {
  const extension: ToolMetadata = { ...readExtension(row) };
  delete extension.truncated;
  delete extension.fullOutput;

  if (Object.keys(fullOutput).length > 0)
    Object.assign(extension, { truncated: true, fullOutput });

  return { ...row, _meta: { ...row._meta, argo: extension } };
};

// A row that never held capped output stays without Argo truncation fields.
const markTruncation = (row: ToolRow, fullOutput: FullOutput): ToolRow => {
  if (
    readExtension(row).truncated !== true &&
    Object.keys(fullOutput).length === 0
  )
    return row;

  return withTruncation(row, fullOutput);
};

const readCappedValues = (
  capped: Partial<Record<OutputField, CappedField>>,
): Partial<ToolRow> =>
  Object.fromEntries(
    Object.entries(capped).map(([field, { value }]) => [field, value]),
  );

// Caps the output fields this update supplied; a field it left out keeps its earlier preview and Blob.
export const capToolOutput = (
  row: ToolRow,
  update: ToolUpdate,
  contentSupplied = update.content != null,
): CappedToolOutput => {
  const capped = capSuppliedFields(row, update, contentSupplied);

  return {
    row: markTruncation(
      { ...row, ...readCappedValues(capped) },
      readFullOutput(row, capped),
    ),
    blobs: Object.values(capped).flatMap(({ blob }) => (blob ? [blob] : [])),
  };
};
