import { isToolCallRunning, type ToolCallUpdate } from '@repo/contracts';
import {
  type CodeSection,
  CodeSections,
} from '@repo/kit/primitives/content/code';
import { Text } from '@repo/kit/primitives/content/text';
import type * as React from 'react';
import { use } from 'react';
import { View } from 'react-native';
import { z } from 'zod';
import { shellRuns } from '#lib/product/shell-code';
import { useOpenedToolCall } from '../../hooks/full-tool-output-context';
import { toolCallFacts } from '../../view/feed-row-facts';
import { fileName } from '../../view/file-edit-label';
import { toolCallImages, withoutImages } from '../../view/tool-call-images';
import { imageStackAside } from '../feed-image-stack';
import {
  ToolCallDisclosure,
  toolCallDisclosureProps,
} from '../tool-call-disclosure';
import { GroupChild } from '../tool-call-group/group-child';
import { GroupLiveId } from '../tool-call-group/group-live-id';
import { toolCallIcon } from '../tool-call-icon';
import { ToolOutput, ToolText } from '../tool-output';
import { ToolCallBadge } from './tool-call-badge';
import { ToolCallDetails } from './tool-call-details';

export interface ToolCallRowProps {
  row: ToolCallUpdate;
  initialOpen?: boolean;
  awaitingApproval?: boolean;
}

// A stop, and a failure the body does not already say in words, are named under the output.
const settledLabels = new Map<ToolCallUpdate['status'], string>([
  ['failed', 'Failed'],
  ['cancelled', 'Stopped'],
]);

function SettledStatus({
  row,
}: {
  row: ToolCallUpdate;
}): React.JSX.Element | null {
  // The details name their own failure beside its message.
  const said = row.status === 'failed' && drawsDetails(row);
  const label = said ? undefined : settledLabels.get(row.status);

  return label ? (
    <View className="px-3 pb-2">
      <Text className="text-muted-foreground">{label}</Text>
    </View>
  ) : null;
}

const toolCallPath = (row: ToolCallUpdate): string | undefined => {
  const path = toolCallFacts(row).path;

  return path ? fileName(path) : undefined;
};

// What a command reported only raw, as the text it printed.
const rawCommandOutput = (row: ToolCallUpdate): string => {
  const output = row.rawOutput;

  if (output == null) return '';

  return typeof output === 'string' ? output : JSON.stringify(output, null, 2);
};

const RawReadPayload = z.union([
  z.object({ content: z.string() }),
  z.object({ text: z.string() }),
]);

// What a Read call reported only raw, as the file's text.
const rawReadText = (row: ToolCallUpdate): string | undefined => {
  if (row.kind !== 'read' || row.status === 'failed' || row.rawOutput == null)
    return undefined;

  const output = row.rawOutput;

  if (typeof output === 'string') return output.length > 0 ? output : undefined;

  const parsed = RawReadPayload.safeParse(output);

  if (!parsed.success) return undefined;

  return 'content' in parsed.data ? parsed.data.content : parsed.data.text;
};

// The command line as a Shell block draws it, with only each command's name in the accent, then what it printed.
const shellSection = (command: string, output: string): CodeSection => ({
  title: 'Shell',
  code: output ? `$ ${command}\n${output}` : `$ ${command}`,
  runs: shellRuns(command, output),
});

// A command shows its command line and raw output; a Read call shows the file; an MCP or Operation call shows its fields and outcome.
function RawToolOutput({
  row,
}: {
  row: ToolCallUpdate;
}): React.JSX.Element | null {
  const command = toolCallFacts(row).command;

  if (command !== undefined)
    return (
      <CodeSections sections={[shellSection(command, rawCommandOutput(row))]} />
    );

  const readText = rawReadText(row);

  if (readText !== undefined)
    return <ToolText text={readText} fileName={toolCallPath(row)} />;

  return <ToolCallDetails row={row} />;
}

const showsRawOutput = (row: ToolCallUpdate): boolean =>
  withoutImages(row.content).length === row.content.length;

const hasRawSection = (row: ToolCallUpdate): boolean =>
  row.rawInput != null || row.rawOutput != null;

// Whether the body is the labelled details: no content to draw, no Read file body, and no command line.
const drawsDetails = (row: ToolCallUpdate): boolean =>
  row.content.length === 0 &&
  toolCallFacts(row).command === undefined &&
  rawReadText(row) === undefined;

// A call that returned images draws them as thumbnails on its header; its raw output only repeats their bytes.
function ToolCallBody({
  row,
}: {
  row: ToolCallUpdate;
}): React.JSX.Element | null {
  const content = withoutImages(row.content);

  if (content.length > 0)
    return <ToolOutput content={content} fileName={toolCallPath(row)} />;

  return showsRawOutput(row) ? <RawToolOutput row={row} /> : null;
}

// Whether ToolCallRowOutput draws anything, so a call with nothing to show yet draws no chevron.
function hasRowOutput(row: ToolCallUpdate): boolean {
  return [
    withoutImages(row.content).length > 0,
    showsRawOutput(row) && hasRawSection(row),
    settledLabels.has(row.status),
  ].some(Boolean);
}

function ToolCallRowOutput({
  row,
}: {
  row: ToolCallUpdate;
}): React.JSX.Element {
  // The previews stand in while the whole output comes.
  const opened = useOpenedToolCall(row);

  return (
    <>
      <ToolCallBody row={opened} />
      <SettledStatus row={row} />
    </>
  );
}

function rowDisclosureProps(
  { row, awaitingApproval, initialOpen }: ToolCallRowProps,
  groupChild: boolean,
): Omit<React.ComponentProps<typeof ToolCallDisclosure>, 'children'> {
  return {
    ...toolCallDisclosureProps(row, awaitingApproval, groupChild),
    icon: toolCallIcon(row),
    running: isToolCallRunning(row),
    failed: row.status === 'failed',
    // Folded until a person opens it, in a group or not.
    initialOpen,
    disabled: !hasRowOutput(row),
    aside: imageStackAside(toolCallImages(row), 'row'),
    badge: <ToolCallBadge row={row} />,
  };
}

function ToolCallRowDisclosure(props: ToolCallRowProps): React.JSX.Element {
  return (
    <ToolCallDisclosure {...rowDisclosureProps(props, use(GroupChild))}>
      <ToolCallRowOutput row={props.row} />
    </ToolCallDisclosure>
  );
}

export function ToolCallRow(props: ToolCallRowProps): React.JSX.Element {
  const titleInGroup = use(GroupLiveId) === props.row.id;

  return titleInGroup ? (
    <ToolCallRowOutput row={props.row} />
  ) : (
    <ToolCallRowDisclosure {...props} />
  );
}
