import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import {
  createContext,
  Profiler,
  useContext,
  useEffect,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { expect, waitFor, within } from 'storybook/test';
import { cdp } from 'vitest/browser';
import { changeMarks } from '#kit/stage-marks';
import { renderCounter } from '#mocks/render-counts';
import { settleLayout } from '#mocks/story-layout';
import { Link } from '#primitives/content/link';
import { Text } from '#primitives/content/text';
import { LinkPreviewCard } from './link-preview-card';
import {
  LinkPreviewContext,
  type LinkPreviewContentProps,
  type LinkMark,
} from './link-preview-context';
import { pullPreview, webPreview } from './link-preview.mocks';

const href = 'https://example.com/guide';

const cardName = 'Link preview';

const meta = {
  title: 'Tests/Design System/Primitives/Overlays/LinkPreview',
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const previewRenders = renderCounter();

function LinksOnDemand(): ReactElement {
  const [shown, setShown] = useState(false);

  return (
    <Profiler id={previewRenders.id} onRender={previewRenders.onRender}>
      <button onClick={() => setShown(true)}>Show links</button>
      {shown && (
        <p>
          <Link href={href} label="the guide" />{' '}
          <Link href={finalHref} label="the next guide" />
        </p>
      )}
    </Profiler>
  );
}

export const InactiveLinksDoNotMountPopovers: Story = {
  render: () => <LinksOnDemand />,
  play: async ({ canvas, canvasElement, userEvent }) => {
    const counts = await previewRenders.during(canvasElement, async () => {
      await userEvent.click(canvas.getByRole('button', { name: 'Show links' }));
      await canvas.findByRole('link', { name: 'the guide' });
    });

    await expect(counts.Popper?.mounts ?? 0).toBe(0);

    const link = canvas.getByRole('link', { name: 'the guide' });

    const opened = await previewRenders.during(canvasElement, async () => {
      await userEvent.hover(link);
      const tooltip = await within(document.body).findByRole('tooltip');

      await expect(tooltip).toHaveTextContent(href);
      await waitFor(async () => {
        const label = link.getBoundingClientRect();
        const preview = tooltip.getBoundingClientRect();

        await expect(preview.top).toBeGreaterThanOrEqual(label.bottom);
        await expect(preview.left).toBeLessThan(label.right);
        await expect(preview.right).toBeGreaterThan(label.left);
      });
    });

    await expect(opened.Popper?.mounts).toBe(1);
    await expect(canvas.getByRole('link', { name: 'the guide' })).toBe(link);
  },
};

const finalHref = 'https://example.com/next-guide';

const nextTitle = 'The next guide';

const finishLoading = 'Finish loading';

const finishNextLink = 'Finish next link';

const changeLink = 'Change link';

const formerReplySettled = 'Former reply settled';

const delayed = createContext<{
  request: (target: string) => void;
  ready: ReadonlySet<string>;
} | null>(null);

function WaitingForReply({
  href: target,
  children,
}: LinkPreviewContentProps): ReactNode {
  const result = useContext(delayed);
  const request = result?.request;

  useEffect(() => {
    request?.(target);
  }, [request, target]);

  return children(
    result?.ready.has(target) ? (
      <LinkPreviewCard
        data={
          target === href ? webPreview : { ...webPreview, title: nextTitle }
        }
      />
    ) : null,
  );
}

const waiting = { Content: WaitingForReply };

function DelayedPreview({
  canChange = false,
}: {
  canChange?: boolean;
}): ReactElement {
  const [requested, setRequested] = useState<string | null>(null);
  const [ready, setReady] = useState<ReadonlySet<string>>(() => new Set());
  const [target, setTarget] = useState(href);

  const finish = (finished: string): void =>
    setReady((held) => new Set([...held, finished]));

  return (
    <delayed.Provider value={{ request: setRequested, ready }}>
      <LinkPreviewContext value={waiting}>
        <p>
          See{' '}
          <Link
            href={target}
            label={target === href ? 'the guide' : 'the next guide'}
          />{' '}
          for details.
        </p>
        <button disabled={!requested} onClick={() => finish(href)}>
          {finishLoading}
        </button>
        {canChange && (
          <>
            <button
              disabled={requested !== href || target !== href}
              onClick={() => setTarget(finalHref)}
            >
              {changeLink}
            </button>
            {ready.has(href) && <span>{formerReplySettled}</span>}
            <button
              disabled={requested !== finalHref}
              onClick={() => finish(finalHref)}
            >
              {finishNextLink}
            </button>
          </>
        )}
      </LinkPreviewContext>
    </delayed.Provider>
  );
}

export const TooltipBecomesCardWhenReadyWide: Story = {
  render: () => <DelayedPreview />,
  play: async ({ canvas, userEvent }) => {
    await settleLayout('wide');
    const page = within(document.body);
    await userEvent.hover(canvas.getByRole('link'));
    await expect(page.queryByRole('tooltip')).not.toBeInTheDocument();
    await expect(
      canvas.getByRole('button', { name: finishLoading }),
    ).toBeDisabled();
    await expect(await page.findByRole('tooltip')).toHaveTextContent(href);
    // Complete the Server reply without moving focus or the pointer away from the Link.
    const finish = canvas.getByRole('button', { name: finishLoading });
    await waitFor(() => expect(finish).toBeEnabled());
    finish.click();
    await expect(
      await page.findByRole('dialog', { name: cardName }),
    ).toHaveTextContent(webPreview.title);
    await expect(page.queryByRole('tooltip')).not.toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await waitFor(() =>
      expect(page.queryByRole('dialog')).not.toBeInTheDocument(),
    );
  },
};

const failed = {
  Content: ({ children }: LinkPreviewContentProps): ReactNode => children(null),
};

export const MissingPreviewKeepsUrlTooltipWide: Story = {
  render: () => (
    <LinkPreviewContext value={failed}>
      <p>
        See <Link href={href} label="the guide" />.
      </p>
    </LinkPreviewContext>
  ),
  play: async ({ canvas, userEvent }) => {
    await settleLayout('wide');
    const page = within(document.body);
    await userEvent.hover(canvas.getByRole('link'));
    await expect(await page.findByRole('tooltip')).toHaveTextContent(href);
    await userEvent.unhover(canvas.getByRole('link'));
    await waitFor(() =>
      expect(page.queryByRole('tooltip')).not.toBeInTheDocument(),
    );
  },
};

const ready = {
  Content: ({ children }: LinkPreviewContentProps): ReactNode =>
    children(<LinkPreviewCard data={webPreview} />),
};

export const KeyboardFocusKeepsNavigationWide: Story = {
  render: () => (
    <LinkPreviewContext value={ready}>
      <Link href={href} label="the guide" />
    </LinkPreviewContext>
  ),
  play: async ({ canvas, userEvent }) => {
    await settleLayout('wide');

    const link = canvas.getByRole('link');

    link.focus();
    await expect(link).toHaveFocus();
    await expect(link).toHaveAttribute('href', href);

    const preview = await within(document.body).findByRole('dialog', {
      name: cardName,
    });

    await waitFor(() => expect(preview).toBeVisible());
    await expect(link).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    await waitFor(() =>
      expect(
        within(document.body).queryByRole('dialog'),
      ).not.toBeInTheDocument(),
    );
    await expect(link).toHaveFocus();
  },
};

const pullReady = {
  Content: ({ children }: LinkPreviewContentProps): ReactNode =>
    children(
      <LinkPreviewCard
        data={{ ...pullPreview, state: 'open', additions: 238, deletions: 512 }}
      />,
    ),
};

export const CardInsideTextKeepsItsRowsInsideWide: Story = {
  render: () => (
    <LinkPreviewContext value={pullReady}>
      <Text role="body">
        See <Link href={href} label="the pull request" />.
      </Text>
    </LinkPreviewContext>
  ),
  play: async ({ canvas, userEvent }) => {
    await settleLayout('wide');
    await userEvent.hover(canvas.getByRole('link'));

    const card = await within(document.body).findByRole('dialog', {
      name: cardName,
    });

    const edge = card.getBoundingClientRect().right;
    const last = within(card).getByText(/^−/);

    await waitFor(() =>
      expect(last.getBoundingClientRect().right).toBeLessThan(edge),
    );
  },
};

const pullHref = 'https://github.com/example/app/pull/42';

const noop = (): void => {};

function PullCard({ children }: LinkPreviewContentProps): ReactNode {
  return children(<LinkPreviewCard data={pullPreview} />);
}

const marked = {
  Content: PullCard,
  marks: { of: new Map([[pullHref, changeMarks.merged]]), track: noop },
};

export const MarkShowsBeforeHoverWide: Story = {
  render: () => (
    <LinkPreviewContext value={marked}>
      <Text role="body">
        See <Link href={pullHref} label="the pull request" /> and{' '}
        <Link href={href} label="the guide" />.
      </Text>
    </LinkPreviewContext>
  ),
  play: async ({ canvas }) => {
    await settleLayout('wide');
    await expect(await canvas.findAllByTestId('icon-pr-merged')).toHaveLength(
      1,
    );
    // The marked label takes the mark's tone and drops its resting underline; the unmarked one keeps both.
    await expect(
      canvas.getByRole('link', { name: 'the pull request' }),
    ).toHaveClass('text-tone-done-600', 'no-underline');
    await expect(canvas.getByRole('link', { name: 'the guide' })).toHaveClass(
      'underline',
    );
    await expect(
      within(document.body).queryByRole('dialog'),
    ).not.toBeInTheDocument();
  },
};

const replyMark = createContext<(() => void) | null>(null);

function RefreshedPullCard({ children }: LinkPreviewContentProps): ReactNode {
  const refresh = useContext(replyMark);

  useEffect(() => refresh?.(), [refresh]);

  return children(
    <LinkPreviewCard data={{ ...pullPreview, state: 'closed' }} />,
  );
}

function RefreshingMark(): ReactElement {
  const [state, setState] = useState<'open' | 'closed'>('open');
  const [refresh] = useState(() => (): void => setState('closed'));
  const of = new Map<string, LinkMark>([[pullHref, changeMarks[state]]]);

  return (
    <replyMark.Provider value={refresh}>
      <LinkPreviewContext
        value={{ Content: RefreshedPullCard, marks: { of, track: noop } }}
      >
        <Text role="body">
          See <Link href={pullHref} label="the pull request" />.
        </Text>
      </LinkPreviewContext>
    </replyMark.Provider>
  );
}

// The page's mouse outlives a story; one left over the link would hover it as it draws and load before `open` is read.
const pointerToCorner = async (): Promise<void> => {
  await cdp().send('Input.dispatchMouseEvent', {
    type: 'mouseMoved',
    x: 0,
    y: 0,
  });
};

export const HoverRefreshesMarkWide: Story = {
  beforeEach: pointerToCorner,
  render: () => <RefreshingMark />,
  play: async ({ canvas, userEvent }) => {
    await settleLayout('wide');
    await expect(await canvas.findByTestId('icon-pr-open')).toBeInTheDocument();
    await userEvent.hover(canvas.getByRole('link'));
    await expect(
      await canvas.findByTestId('icon-pr-closed'),
    ).toBeInTheDocument();
  },
};

export const AFormerReplyDoesNotReplaceTheCurrentLinkWide: Story = {
  beforeEach: pointerToCorner,
  render: () => <DelayedPreview canChange />,
  play: async ({ canvas, userEvent }) => {
    await settleLayout('wide');
    const page = within(document.body);
    const first = canvas.getByRole('link', { name: 'the guide' });
    await userEvent.hover(first);
    await expect(await page.findByRole('tooltip')).toHaveTextContent(href);

    const change = canvas.getByRole('button', { name: changeLink });
    await waitFor(() => expect(change).toBeEnabled());
    await userEvent.unhover(first);
    await waitFor(() =>
      expect(page.queryByRole('tooltip')).not.toBeInTheDocument(),
    );
    change.click();
    await userEvent.hover(
      await canvas.findByRole('link', { name: 'the next guide' }),
    );
    await expect(await page.findByRole('tooltip')).toHaveTextContent(finalHref);

    const finishNext = canvas.getByRole('button', { name: finishNextLink });
    await waitFor(() => expect(finishNext).toBeEnabled());
    finishNext.click();
    await expect(
      await page.findByRole('dialog', { name: cardName }),
    ).toHaveTextContent(nextTitle);
    canvas.getByRole('button', { name: finishLoading }).click();
    await expect(await canvas.findByText(formerReplySettled)).toBeVisible();

    const card = page.getByRole('dialog', { name: cardName });
    await expect(card).toHaveTextContent(nextTitle);
    await expect(card).not.toHaveTextContent(webPreview.title);
  },
};
