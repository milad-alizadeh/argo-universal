import type { SessionSnapshot } from '@repo/contracts';
import { RetainedPageVisibility } from '@repo/kit/use-shown-page';
import { use, useMemo } from 'react';
import {
  type ChangesRevision,
  type ChangesViewProps,
  initialChangesState,
  keptViewed,
  useChanges,
} from '#features/changes';
import {
  type SessionHeaderProps,
  type SessionPanels,
  SessionMemory,
  useSessionMemory,
} from '#features/sessions';
import type { SessionDetailViewProps } from './session-detail-view';
import { useInspectorPanels } from './use-inspector-panels';

// A Session's Changes marks and folds, kept while the person opens another Session, as its Inspector tabs are.
const changesMemory = new SessionMemory(initialChangesState);

type ChangesHeader = NonNullable<SessionHeaderProps['changes']>;

// Session facts and the legacy signal for a Server without a Checkout revision.
type CheckoutSignals = {
  snapshot: SessionSnapshot | null;
  workRevision: number;
};

// A Session page and what its Changes are read from.
export interface ChangedSession {
  sessionId: string;
  props: SessionDetailViewProps;
  feed: CheckoutSignals;
}

const changesHeader = (
  panels: SessionPanels,
  summary: ChangesHeader['summary'],
): ChangesHeader => ({
  open: panels.state.shown === 'changes',
  onOpenChange: (shown) =>
    shown ? panels.select('changes') : panels.close('changes'),
  summary,
});

// The Server advances this revision for each settled Tool call that may have written the Checkout, even when line totals are unchanged.
function useCheckoutRevision({
  snapshot,
  workRevision,
}: CheckoutSignals): ChangesRevision {
  const checkoutRevision = snapshot?.checkoutRevision;
  const path = snapshot?.checkout.path;
  const branch = snapshot?.checkout.branch;
  const epoch = snapshot?.epoch;
  const legacySnapshot = checkoutRevision === undefined ? snapshot : null;
  const legacyRevision = checkoutRevision === undefined ? workRevision : 0;

  return useMemo(
    () => ({
      checkoutRevision,
      path,
      branch,
      epoch,
      legacySnapshot,
      legacyRevision,
    }),
    [checkoutRevision, path, branch, epoch, legacySnapshot, legacyRevision],
  );
}

interface OpenChanges {
  header: ChangesHeader;
  changes: ChangesViewProps;
}

// A Session page loads its Changes while it is open, and nothing while it is still opening or has failed.
const isOpen = ({ props }: ChangedSession): boolean => props.state === 'open';

// A retained page that is hidden holds its Changes and reloads none.
const useShownOpen = (session: ChangedSession): boolean =>
  use(RetainedPageVisibility) && isOpen(session);

function useOpenChanges(
  session: ChangedSession,
  panels: SessionPanels,
): OpenChanges {
  const { sessionId, feed } = session;
  const revision = useCheckoutRevision(feed);
  const summary = feed.snapshot?.changes;

  // The same header until the tab, the panels or the summary change, so what the Session's header draws is not drawn again with each chunk.
  const header = useMemo(
    () => changesHeader(panels, summary),
    [panels, summary],
  );

  return {
    header,
    changes: useChanges(
      { sessionId, open: useShownOpen(session), revision },
      useSessionMemory(changesMemory, sessionId),
      keptViewed,
    ),
  };
}

/*
 * The open Session's Changes, loaded while its page is. Every Changes surface summarises this one reading of the
 * Checkout (ADR-0039): the Workbench card and the Session's ⋯ menu as much as the Inspector, so the page loads them
 * whether or not the Inspector's Changes tab is shown.
 */
export function useChangedSession(
  session: ChangedSession,
): SessionDetailViewProps {
  const { props } = session;
  const open = props.state === 'open' ? props : undefined;
  const panels = useInspectorPanels(open ?? {}, open?.inspectorPanels);

  const { header, changes } = useOpenChanges(session, panels);
  const held = open?.header;

  // The header the page holds with the Changes it offers: the same object until either changes.
  const withHeader = useMemo(
    () => held && { ...held, changes: header },
    [held, header],
  );

  if (props.state !== 'open' || !withHeader) return props;

  return { ...props, inspectorPanels: panels, changes, header: withHeader };
}
