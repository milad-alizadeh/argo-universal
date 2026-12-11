import { describe, expect, it, type Mock, vi } from 'vitest';
import type { ChangesViewProps } from '#features/changes';
import type { SessionPullRequest } from '#features/sessions';
import { pullRequestMocks } from '../../../../features/sessions/components/session-pull-request.mocks';
import { type CheckoutFilesTargets, withCheckoutFiles } from './checkout-files';

const onCheckout: SessionPullRequest = {
  ...pullRequestMocks.checksRunning,
  onCheckout: true,
};

const elsewhere: SessionPullRequest = pullRequestMocks.checksRunning;

type Targets = Required<CheckoutFilesTargets> & {
  compareWith: Mock<ChangesViewProps['onComparisonChange']>;
  open: Mock<() => void>;
  openUrl: Mock<(url: string) => void>;
};

const targets = (): Targets => ({
  compareWith: vi.fn<ChangesViewProps['onComparisonChange']>(),
  open: vi.fn<() => void>(),
  openUrl: vi.fn<(url: string) => void>(),
});

describe("a Change row's files", () => {
  it("open the Checkout's Changes against main for the Change on the Checkout", () => {
    const opens = targets();
    const [change] = withCheckoutFiles([onCheckout], opens);

    change?.onOpenFiles?.();

    expect(opens.compareWith).toHaveBeenCalledWith({ kind: 'main' });
    expect(opens.open).toHaveBeenCalledTimes(1);
    expect(change?.filesOnCodeHost).toBeUndefined();
  });

  it('open the files on GitHub until the Changes have loaded', () => {
    const opens = { ...targets(), compareWith: undefined };
    const [change] = withCheckoutFiles([onCheckout], opens);

    change?.onOpenFiles?.();

    expect(opens.openUrl).toHaveBeenCalledWith(`${onCheckout.url}/files`);
    expect(opens.open).not.toHaveBeenCalled();
  });

  it("open another pull request's files on GitHub", () => {
    const opens = targets();
    const [change] = withCheckoutFiles([elsewhere], opens);

    change?.onOpenFiles?.();

    expect(opens.openUrl).toHaveBeenCalledWith(`${elsewhere.url}/files`);
    expect(opens.open).not.toHaveBeenCalled();
    expect(change?.filesOnCodeHost).toBe(true);
  });

  it('open nothing for a pull request with no address', () => {
    const [change] = withCheckoutFiles(
      [{ ...elsewhere, url: undefined }],
      targets(),
    );

    expect(change?.onOpenFiles).toBeUndefined();
  });
});
