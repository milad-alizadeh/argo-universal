import { FieldGroup } from '@repo/kit/primitives/fields/field-group';
import type * as React from 'react';
import type { SessionCalloutProps } from '#features/sessions';

type Authenticate = Extract<SessionCalloutProps, { kind: 'authenticate' }>;

const actionRow = (
  key: string,
  title: string,
  onPress: () => void,
): React.JSX.Element => (
  <FieldGroup.Link key={key} title={title} action onPress={onPress} />
);

const pendingRows = (callout: Authenticate): React.JSX.Element[] => [
  <FieldGroup.Value
    key="pending"
    title={`Authenticating to ${callout.agentName}…`}
    value=""
  />,
  actionRow('cancel', 'Cancel', callout.onCancel),
];

const methodRows = (callout: Authenticate): React.JSX.Element[] =>
  callout.methods.map((method) =>
    actionRow(method.id, method.name, () => callout.onAuthenticate(method.id)),
  );

// The same choices as the web's sign-in callout, drawn as native Settings rows (ADR-0042).
export function signInRows(callout: SessionCalloutProps): React.ReactNode {
  if (callout.kind === 'launch')
    return [
      <FieldGroup.Value key="failed" title={callout.message} value="" />,
      actionRow('retry', 'Retry', callout.onRetry),
    ];

  if (callout.kind !== 'authenticate')
    return <FieldGroup.Value title="Loading…" value="" />;

  return callout.pending ? pendingRows(callout) : methodRows(callout);
}

// Why the last attempt failed, or the Agent's own words beside its one method, as a web callout says itself.
export function signInHint(callout: SessionCalloutProps): string {
  if (callout.kind !== 'authenticate') return '';

  const words = callout.methods.length > 1 ? undefined : callout.message;
  const hint = callout.failure ?? words;

  return hint ? `${hint} ` : '';
}
