import { SessionRowDrawingContext } from '@repo/kit/session-row-drawing';
import { type ReactNode, useMemo } from 'react';
import {
  type OpenPluginItemPage,
  useSessionListUpdates,
} from '#features/sessions';
import { drawFeedSessionRow, drawPluginSessionRow } from './plugin-session-row';

interface ProviderProps {
  onOpenPluginPage: OpenPluginItemPage;
  children: ReactNode;
}

/*
 * Around a Plugin's tree, so a SessionRow in it draws the App's row for its Session, kept live by the list's updates;
 * a Plugin item on the row opens its page through `onOpenPluginPage`.
 */
export function PluginSessionRowProvider(props: ProviderProps): ReactNode {
  return <SessionRowsProvider {...props} draws={drawPluginSessionRow} />;
}

// Around the Feed, so a Started Session card draws the App's row for each Session it holds, archived ones included.
export function FeedSessionRowProvider(props: ProviderProps): ReactNode {
  return <SessionRowsProvider {...props} draws={drawFeedSessionRow} />;
}

type Draws = typeof drawPluginSessionRow;

function SessionRowsProvider({
  onOpenPluginPage,
  draws,
  children,
}: ProviderProps & { draws: Draws }): ReactNode {
  useSessionListUpdates();

  const draw = useMemo(
    () => draws(onOpenPluginPage),
    [draws, onOpenPluginPage],
  );

  return (
    <SessionRowDrawingContext value={draw}>{children}</SessionRowDrawingContext>
  );
}
