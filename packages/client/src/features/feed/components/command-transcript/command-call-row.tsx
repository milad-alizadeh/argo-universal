import { isToolCallRunning } from '@repo/contracts';
import type * as React from 'react';
import { use } from 'react';
import { toolCallFacts } from '../../view/feed-row-facts';
import type { FeedToolCall } from '../../view/feed-view';
import { toolCallTitle } from '../../view/tool-call-title';
import { ToolCallDisclosure } from '../tool-call-disclosure';
import { GroupChild } from '../tool-call-group/group-child';
import { GroupLiveId } from '../tool-call-group/group-live-id';
import { CommandTranscript } from './command-transcript';

export interface CommandCallRowProps {
  call: FeedToolCall;
  // The group's title already stands for this command, so its Shell box draws with no row of its own.
  bare?: boolean;
  // Fixes the clock a running command counts from, for stories and tests.
  now?: number;
}

/*
 * One command of the Feed. Inside a group it is a row named by its command, open from the start so opening the
 * group shows every command and what it printed; the row folds that one command away. Alone it is its Shell box.
 */
export function CommandCallRow({
  call,
  bare = false,
  now,
}: CommandCallRowProps): React.JSX.Element {
  const grouped = use(GroupChild);
  const titled = use(GroupLiveId) === call.row.id;
  const row = grouped && !bare && !titled;

  const box = (
    <CommandTranscript
      calls={[call]}
      now={now}
      initialOutputMode={grouped ? 'expanded' : undefined}
      underRow={grouped}
    />
  );

  if (!row) return box;

  return (
    <ToolCallDisclosure
      label={toolCallTitle(call.row, call.awaitingApproval, true)}
      icon="terminal"
      running={isToolCallRunning(call.row)}
      failed={toolCallFacts(call.row).failed}
      entryKey={call.row.id}
      initialOpen
    >
      {box}
    </ToolCallDisclosure>
  );
}
