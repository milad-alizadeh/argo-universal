import type { ChangesViewProps } from '#features/changes';
import type { SessionPullRequest } from '#features/sessions';

export type CheckoutFilesTargets = {
  // Sets the Changes' comparison; absent until the Changes have loaded.
  compareWith?: ChangesViewProps['onComparisonChange'];
  // Shows the Checkout's Changes.
  open: () => void;
  // Opens a link on the code host.
  openUrl: (url: string) => void;
};

/*
 * A Change the Plugin marks as the Checkout's own line of work opens the Checkout's Changes against main, in the Changes
 * tab. Any other pull request's files stay on GitHub (the Inspector holds no pull request, ADR-0052), so its total opens
 * them there, as does the Checkout's own until its Changes have loaded.
 */
const filesOf = (
  change: SessionPullRequest,
  { compareWith, open, openUrl }: CheckoutFilesTargets,
): Pick<SessionPullRequest, 'onOpenFiles' | 'filesOnCodeHost'> => {
  if (change.onCheckout && compareWith)
    return {
      onOpenFiles: () => {
        compareWith({ kind: 'main' });
        open();
      },
    };

  const { url } = change;

  return url
    ? { onOpenFiles: () => openUrl(`${url}/files`), filesOnCodeHost: true }
    : {};
};

export const withCheckoutFiles = (
  pullRequests: readonly SessionPullRequest[],
  targets: CheckoutFilesTargets,
): SessionPullRequest[] =>
  pullRequests.map((change) => ({ ...change, ...filesOf(change, targets) }));
