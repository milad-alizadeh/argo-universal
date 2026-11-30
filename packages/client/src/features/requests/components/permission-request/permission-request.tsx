import { Text } from '@repo/kit/primitives/content/text';
import type { ReactNode } from 'react';
import { Platform, View } from 'react-native';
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
      sheetLabel={props.request.title}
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

  return (
    <View className="gap-4 pt-1 ios:pt-9 web:px-4 wide:gap-3 wide:px-0 wide:pt-0">
      <RequestHeading
        icon="hand"
        title={props.request.title}
        hint={permissionReason(props)}
      />
      {input && <PermissionInput input={input} />}
    </View>
  );
}

const permissionInput = (props: PermissionRequestProps): string | undefined =>
  props.input ?? props.request.operation?.input;

const permissionReason = (props: PermissionRequestProps): string | undefined =>
  props.reason ?? props.request.operation?.description;

function PermissionInput({ input }: { input: string }): ReactNode {
  return (
    <View className="ios:mx-4 android:mx-4 min-h-13 rounded-xl android:rounded-2xl bg-muted px-4 py-3.5 wide:mx-0 wide:min-h-11 wide:bg-card wide:px-3.5 wide:py-2 wide:shadow-control">
      <Text role="code">{input}</Text>
    </View>
  );
}
