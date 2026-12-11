import type * as React from 'react';
import { SessionLogo } from './session-row-logo';
import type { SessionRowProps } from './session-row-props';

type SessionMarkProps = Pick<
  SessionRowProps,
  'session' | 'logo' | 'logoMotion'
>;

// The Agent's bare logo, on a phone as in the sidebar; the Session's status ends the row.
export function SessionMark(props: SessionMarkProps): React.JSX.Element {
  return (
    <SessionLogo
      logo={props.logo}
      status={props.session.status}
      size="sm"
      motion={props.logoMotion}
    />
  );
}
