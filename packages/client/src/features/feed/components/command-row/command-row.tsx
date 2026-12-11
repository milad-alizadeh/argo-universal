import type {
  ToolCallContent,
  ToolCallTerminal,
  ToolCallUpdate,
} from '@repo/contracts';
import { Icon } from '@repo/kit/primitives/content/icon';
import { Text } from '@repo/kit/primitives/content/text';
import { cn } from '@repo/kit/utils';
import type * as React from 'react';
import { use } from 'react';
import { View } from 'react-native';
import { ShellCode } from '#lib/product/shell-code';
import { useOpenedToolCall } from '../../hooks/full-tool-output-context';
import { useToolCallDuration } from '../../hooks/use-tool-call-duration';
import {
  ToolCallDisclosure,
  toolCallDisclosureProps,
} from '../tool-call-disclosure';
import { GroupChild } from '../tool-call-group/group-child';
import { GroupLiveId } from '../tool-call-group/group-live-id';
import { ToolOutput } from '../tool-output';
import {
  type CommandFooterState,
  type CommandState,
  commandState,
} from './command-state';

export interface CommandRowProps {
  row: ToolCallUpdate;
  initialOpen?: boolean;
  now?: number;
  awaitingApproval?: boolean;
}

type CommandDisclosureProps = CommandRowProps & {
  terminal: ToolCallTerminal;
  duration: string | undefined;
};

const destructiveClassName = 'text-danger';

const nonTerminalContent = (row: ToolCallUpdate): ToolCallContent[] =>
  row.content.filter((block) => block.type !== 'terminal');

const openedTerminal = (row: ToolCallUpdate): ToolCallTerminal | undefined =>
  row.content.find((block) => block.type === 'terminal');

function OutcomeIcon({ failed }: { failed: boolean }): React.JSX.Element {
  return (
    <Icon
      name={failed ? 'close' : 'check'}
      className={cn('text-success', failed && destructiveClassName)}
    />
  );
}

function OutcomeText({
  failed,
  outcome,
}: CommandFooterState): React.JSX.Element {
  return (
    <Text
      role="code"
      className={cn('text-muted-foreground', failed && destructiveClassName)}
    >
      {outcome}
    </Text>
  );
}

function CommandFooter(props: CommandFooterState): React.JSX.Element {
  return (
    <View className="flex-row items-center gap-1.5">
      {props.settled && <OutcomeIcon failed={props.failed} />}
      <OutcomeText {...props} />
    </View>
  );
}

function CommandOutput(
  props: CommandDisclosureProps & { state: CommandState },
): React.JSX.Element {
  // The previews stand in while the whole output comes.
  const opened = useOpenedToolCall(props.row);
  const terminal = openedTerminal(opened) ?? props.terminal;

  return (
    <>
      <ShellCode
        command={terminal.command}
        output={terminal.output}
        footer={<CommandFooter {...props.state.footer} />}
      />
      <ToolOutput content={nonTerminalContent(opened)} row={opened} />
    </>
  );
}

function useCommandDisclosureProps(
  props: CommandDisclosureProps,
): Omit<React.ComponentProps<typeof ToolCallDisclosure>, 'children'> {
  const labels = toolCallDisclosureProps(
    props.row,
    props.awaitingApproval,
    use(GroupChild),
  );

  return { ...labels, icon: 'terminal', initialOpen: props.initialOpen };
}

function CommandDisclosure(props: CommandDisclosureProps): React.JSX.Element {
  const state = commandState(props);
  const disclosure = useCommandDisclosureProps(props);
  const titleInGroup = use(GroupLiveId) === props.row.id;

  if (titleInGroup) return <CommandOutput {...props} state={state} />;

  return (
    <ToolCallDisclosure {...disclosure} {...state.disclosure}>
      <CommandOutput {...props} state={state} />
    </ToolCallDisclosure>
  );
}

export function CommandRow(props: CommandRowProps): React.JSX.Element | null {
  const duration = useToolCallDuration(props.row, props.now);

  const terminal = props.row.content.find(
    (content) => content.type === 'terminal',
  );

  return terminal ? (
    <CommandDisclosure {...props} terminal={terminal} duration={duration} />
  ) : null;
}
