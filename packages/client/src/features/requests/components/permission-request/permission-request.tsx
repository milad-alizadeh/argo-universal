import { Text } from '@repo/kit/primitives/content/text';
import type { ReactNode } from 'react';
import { Platform, View } from 'react-native';
import { ShellCode } from '../../../feed/components/shell-code';
import {
  PlanRequest,
  type PlanRequestActions,
} from '../plan-request/plan-request';
import {
  RequestCard,
  type RequestCardProps,
} from '../request-card/request-card';
import { RequestHeading } from '../request-card/request-heading';
import { PermissionActions } from './permission-actions';
import {
  type PermissionAnswers,
  type PermissionAnswersInput,
  usePermissionAnswers,
} from './use-permission-answers';

export interface PermissionRequestProps
  extends PermissionAnswersInput, PlanRequestActions {
  input?: string;
  reason?: string;
  error?: string;
}

type Answering = Pick<
  RequestCardProps,
  'onEnter' | 'footerClassName' | 'actions'
>;

// A request to leave plan mode shows its plan; any other asks to let its Tool call run.
export function PermissionRequest(props: PermissionRequestProps): ReactNode {
  const plan = props.request.plan;

  if (plan) return <PlanRequest {...props} plan={plan} />;

  return <ToolPermissionRequest {...props} />;
}

function ToolPermissionRequest(props: PermissionRequestProps): ReactNode {
  const answers = usePermissionAnswers(props);

  return (
    <RequestCard
      surface="tray"
      sheetLabel={requestTitle(props.request.title)}
      fittedSheet={Platform.OS !== 'web'}
      state={props.state}
      error={props.error}
      {...answering(answers)}
    >
      <PermissionBody {...props} />
    </RequestCard>
  );
}

// Enter and the footer answer the request.
function answering(answers: PermissionAnswers): Answering {
  return {
    onEnter: answers.enter,
    footerClassName: 'justify-end',
    actions: (
      <PermissionActions
        {...answers}
        disabled={answers.inactive}
        onChoose={answers.choose}
        onPick={answers.pick}
      />
    ),
  };
}

function PermissionBody(props: PermissionRequestProps): ReactNode {
  const input = permissionInput(props);
  const command = input
    ? shellCommand(input)
    : commandFromTitle(props.request.title);

  return (
    <View className="gap-4 pt-1 ios:pt-9 web:px-4 wide:gap-3 wide:px-0 wide:pt-0">
      <RequestHeading
        icon="hand"
        title={requestTitle(props.request.title)}
        hint={permissionReason(props)}
      />
      {command ? (
        <PermissionCommand command={command} />
      ) : (
        input && <PermissionInput input={input} />
      )}
    </View>
  );
}

// The sheet and the heading take the first line. A later line is the command, drawn once below.
const requestTitle = (title: string): string => {
  if (!title.includes('\n')) return title;

  const line = title.split('\n').find((part) => part.trim());

  return (line ?? title).trim();
};

const fileEditLine = /^(?:Edited|Added|Deleted|Moved) \S/;

// A file list and an Operation's JSON stay prose. A command of more than one line is a Shell block.
const isShellCommand = (input: string): boolean =>
  input.includes('\n') && !isJsonText(input) && !isFileList(input);

const isJsonText = (input: string): boolean => {
  const trimmed = input.trimStart();

  return trimmed.startsWith('{') || trimmed.startsWith('[');
};

const isFileList = (input: string): boolean =>
  input.split('\n').every((line) => fileEditLine.test(line));

const shellCommand = (input: string | undefined): string | undefined =>
  input && isShellCommand(input) ? input : undefined;

const wrappedCommand = /^Execute `([\s\S]+)`$/;

// Some Agents put the command in the title and send no separate input.
const commandFromTitle = (title: string): string | undefined => {
  const command = wrappedCommand.exec(title.trim())?.[1];

  return command && isShellCommand(command) ? command : undefined;
};

const permissionInput = (props: PermissionRequestProps): string | undefined =>
  props.input ?? props.request.operation?.input;

const permissionReason = (props: PermissionRequestProps): string | undefined =>
  props.reason ?? props.request.operation?.description;

function PermissionCommand({ command }: { command: string }): ReactNode {
  return (
    <View className="ios:mx-4 android:mx-4 wide:mx-0">
      <ShellCode command={command} />
    </View>
  );
}

function PermissionInput({ input }: { input: string }): ReactNode {
  return (
    <View className="ios:mx-4 android:mx-4 min-h-13 rounded-xl android:rounded-2xl bg-muted px-4 py-3.5 wide:mx-0 wide:min-h-11 wide:bg-card wide:px-3.5 wide:py-2 wide:shadow-control">
      <Text role="code">{input}</Text>
    </View>
  );
}
