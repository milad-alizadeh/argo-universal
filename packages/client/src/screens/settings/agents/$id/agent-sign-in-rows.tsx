import type * as React from 'react';
import { SessionCallout, type SessionCalloutProps } from '#features/sessions';

// The web draws the Session's own sign-in callout in the Account section; a native form takes only its own rows.
export const signInRows = (callout: SessionCalloutProps): React.ReactNode => (
  <SessionCallout {...callout} />
);

export const signInHint = (_callout: SessionCalloutProps): string => '';
