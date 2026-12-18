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
 * One command of the Feed. Inside a group it is a row named by its command, folded until a person opens it, when
 * it shows what it printed. Alone, or the only command of its group, it is its box, its output folded until pressed.
 */
export function CommandCallRow({
  call,
  isOnlyCommand = false,
  now,
}: CommandCallRowProps): React.JSX.Element {
  const isGrouped = use(GroupChild);
  const isTitledByGroup = use(GroupLiveId) === call.row.id;
  const facts = toolCallFacts(call.row);

  const ownRow = isGrouped && !isOnlyCommand && !isTitledByGroup;

  // A row a person opened, or the running command that titles the group they opened, shows its output at once.
  const box = (
    <CommandTranscript
      calls={[call]}
      now={now}
      initialOutputMode={ownRow || isTitledByGroup ? 'expanded' : undefined}
    />
  );

  if (!ownRow) return box;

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
    >
      {box}
    </FeedDisclosure>
  );
}
