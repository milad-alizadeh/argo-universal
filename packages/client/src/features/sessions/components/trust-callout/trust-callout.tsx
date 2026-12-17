import { Callout, CalloutButton } from '@repo/kit/primitives/status/callout';
import type * as React from 'react';
import type { TrustCalloutProps } from '../../types/session-callout';

export type { TrustCalloutProps } from '../../types/session-callout';

// The Agent will not open a folder until its owner trusts it. Trust saves that and opens the Session again; Don't Trust leaves it closed.
export function TrustCallout(props: TrustCalloutProps): React.JSX.Element {
  return (
    <Callout
      tone={props.declined ? 'danger' : undefined}
      title="Trust This Folder?"
      description={
        props.declined
          ? `The Agent cannot open ${props.path} until you trust it.`
          : `The Agent can run code and read files in ${props.path}. Do you trust it?`
      }
      actions={<TrustActions {...props} />}
    />
  );
}

function TrustActions(props: TrustCalloutProps): React.JSX.Element {
  return (
    <>
      <CalloutButton
        label="Trust"
        disabled={props.pending}
        onPress={props.onTrust}
      />
      {!props.declined && (
        <CalloutButton
          variant="secondary"
          label="Don't Trust"
          disabled={props.pending}
          onPress={props.onDecline}
        />
      )}
    </>
  );
}
