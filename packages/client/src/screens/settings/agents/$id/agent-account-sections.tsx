import type { AgentAccount } from '@repo/contracts';
import { FieldGroup } from '@repo/kit/primitives/fields/field-group';
import type * as React from 'react';
import type {
  SessionCalloutProps,
  TerminalSignInProps,
} from '#features/sessions';
import { signInHint, signInRows } from './agent-sign-in-rows';

export interface AgentAccountPanel {
  account: AgentAccount;
  serverName: string;
  // The sign-in a signed-out Agent offers, and its running terminal method.
  signIn?: SessionCalloutProps;
  signInTerminal?: TerminalSignInProps;
  onSignOut: () => void;
  // The Sign out question opened.
  onAskSignOut?: () => void;
}

export const accountSignOutCopy = {
  signOut: 'Sign out',
  signInNeeded: 'Sign-in needed',
};

type SectionsProps = AgentAccountPanel & {
  agentName: string;
  onSignOutPress: () => void;
};

const accountTitle = 'Account';

const signedInFooter = ({
  agentName,
  serverName,
  account,
}: SectionsProps): string =>
  account.sharesCliSignIn
    ? `This is the account ${agentName} uses on ${serverName}. To switch, sign out and sign in with the other account.`
    : `This is the account ${agentName} uses for new Sessions on ${serverName}. A Session already running keeps the account it started with.`;

const identityRows = ({ account }: AgentAccount): React.JSX.Element[] =>
  [
    ['Plan', account?.label],
    ['Email', account?.email],
    ['Organization', account?.organization],
  ].flatMap(([title = '', value]) =>
    value ? [<FieldGroup.Value key={title} title={title} value={value} />] : [],
  );

// FieldGroup finds its sections by element type, so each is an element built here, not a component.
const signOutSection = (
  props: SectionsProps,
  footer?: string,
): React.JSX.Element | null =>
  props.account.signOut ? (
    <FieldGroup.Section footer={footer}>
      <FieldGroup.Link
        title={accountSignOutCopy.signOut}
        action
        destructive
        onPress={props.onSignOutPress}
      />
    </FieldGroup.Section>
  ) : null;

const signedInSections = (props: SectionsProps): React.JSX.Element => {
  const footer = signedInFooter(props);

  return (
    <>
      <FieldGroup.Section
        title={accountTitle}
        footer={props.account.signOut ? undefined : footer}
      >
        {identityRows(props.account)}
      </FieldGroup.Section>
      {signOutSection(props, footer)}
    </>
  );
};

const signedOutSection = (props: SectionsProps): React.JSX.Element => (
  <FieldGroup.Section
    title={accountTitle}
    footer={`${props.signIn ? signInHint(props.signIn) : ''}Not signed in on ${props.serverName}.`}
  >
    <FieldGroup.Value
      title="Status"
      value={accountSignOutCopy.signInNeeded}
      dot="warning"
    />
    {props.signIn && signInRows(props.signIn)}
  </FieldGroup.Section>
);

// An Agent that names no account (no `auth.status`, or `unknown`) shows only the Sign out it advertises.
export function accountSections(
  props: SectionsProps,
): React.JSX.Element | null {
  const { state } = props.account;

  if (state === 'unauthenticated') return signedOutSection(props);

  return state === 'authenticated'
    ? signedInSections(props)
    : signOutSection(props);
}
