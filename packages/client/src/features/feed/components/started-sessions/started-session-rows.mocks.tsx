import {
  SessionRowDrawingContext,
  type SessionRowDrawingProps,
} from '@repo/kit/session-row-drawing';
import type * as React from 'react';
import { SessionRow } from '#features/sessions';
import { startedSessionFixtures } from './started-session-rows-fixtures';

type OpenSession = (sessionId: string) => void;

// Stands in for the App's connected row with fixture Sessions, since a story reads no data.
const drawFixtureRow =
  (onSelect: OpenSession) =>
  ({ sessionId }: SessionRowDrawingProps): React.JSX.Element | null => {
    const fixture = startedSessionFixtures.find(
      ({ session }) => session.sessionId === sessionId,
    );

    return fixture ? <SessionRow {...fixture} onSelect={onSelect} /> : null;
  };

// Draws a kit SessionRow from the fixture Sessions, as the Session screen draws it from the live ones.
export function WithStartedSessionRows({
  onSelect,
  children,
}: {
  onSelect: OpenSession;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <SessionRowDrawingContext value={drawFixtureRow(onSelect)}>
      {children}
    </SessionRowDrawingContext>
  );
}

// The App draws no Session rows here, as in a Subagent's Feed.
export function WithoutSessionRows({
  children,
}: {
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <SessionRowDrawingContext value={null}>{children}</SessionRowDrawingContext>
  );
}
