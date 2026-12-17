import { isToolCallRunning } from '@repo/contracts';
import type * as React from 'react';
import { use } from 'react';
import { toolCallFacts } from '../../view/feed-row-facts';
import type { FeedToolCall } from '../../view/feed-view';
import { toolCallTitle } from '../../view/tool-call-title';
import { FeedDisclosure } from '../feed-disclosure';
import { chosenPermissionKind } from '../permission-outcome';
import { GroupChild } from '../tool-call-group/group-child';
import { GroupLiveId } from '../tool-call-group/group-live-id';
import { CommandTranscript } from './command-transcript';

export interface CommandCallRowProps {
  call: FeedToolCall;
  // The group's title already stands for this command, so its box draws with no row of its own.
  isOnlyCommand?: boolean;
  // Fixes the clock a running command counts from, for stories and tests.
  now?: number;
}

/*
 * One command of the Feed. Inside a group it is a row named by its command, open from the start so opening the
 * group shows every command and what it printed; the row folds that one command away. Alone it is its box.
 */
export function CommandCallRow({
  call,
  isOnlyCommand = false,
  now,
}: CommandCallRowProps): React.JSX.Element {
  const isGrouped = use(GroupChild);
  const isTitledByGroup = use(GroupLiveId) === call.row.id;
  const facts = toolCallFacts(call.row);

  const box = (
    <CommandTranscript
      calls={[call]}
      now={now}
      initialOutputMode={isGrouped ? 'expanded' : undefined}
    />
  );

  if (!isGrouped || isOnlyCommand || isTitledByGroup) return box;

  // The box under the row says how the command was answered; the row only strikes a denied command's name.
  return (
    <FeedDisclosure
      label={toolCallTitle(call.row, call.awaitingApproval, true)}
      icon="terminal"
      running={isToolCallRunning(call.row)}
      failed={facts.failed}
      denied={chosenPermissionKind(facts.permissionOutcome)?.startsWith(
        'reject',
      )}
      entryKey={call.row.id}
      initialOpen
    >
      {box}
    </FeedDisclosure>
  );
}
