import { layoutWidths, settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type * as React from 'react';
import { View } from 'react-native';
import { expect, fn, spyOn, userEvent, waitFor, within } from 'storybook/test';
import { FeedMediaContext } from '../../hooks/feed-media-context';
import {
  storyClipUri,
  storyFeedMedia,
  storyPosterUri,
} from '../feed-media/feed-media.mocks';
import { AgentMessage } from './agent-message';
import { imageAnswer, mediaAnswer } from './agent-message-fixtures';

const meta = {
  title: 'Tests/Feed/AgentMessage/Media',
  globals: { mode: 'light' },
  component: AgentMessage,
  // The Feed gives every row its full width.
  decorators: [
    (Story): React.JSX.Element => (
      <View className="w-full">
        <Story />
      </View>
    ),
  ],
  args: mediaAnswer,
} satisfies Meta<typeof AgentMessage>;

export default meta;

type Story = StoryObj<typeof meta>;

type PlayContext = Parameters<NonNullable<Story['play']>>[0];

const recording = /^Play video, checkout-flow\.mov/;

const hosted = /^Play video, Designing for the Dynamic Island/;

const players = (root: Document): number =>
  root.querySelectorAll('video, iframe').length;

// Every thumbnail lies inside the message's width, however narrow the window.
async function thumbnailsInside(canvasElement: HTMLElement): Promise<void> {
  const row = canvasElement.getBoundingClientRect();

  for (const button of within(canvasElement).getAllByRole('button')) {
    const box = button.getBoundingClientRect();

    await expect(box.left).toBeGreaterThanOrEqual(row.left);
    await expect(box.right).toBeLessThanOrEqual(row.right);
  }
}

// Each named video and image draws as a thumbnail; nothing plays and no player exists until one is pressed.
export const NothingPlaysAtRest: Story = {
  play: async ({ canvas, canvasElement }: PlayContext): Promise<void> => {
    await settleLayout(layoutWidths.phone);
    await expect(canvas.getByRole('button', { name: recording })).toBeVisible();
    await expect(canvas.getByRole('button', { name: hosted })).toBeVisible();
    await expect(
      canvas.getByRole('button', {
        name: 'Open image, Settings after the fix',
      }),
    ).toBeVisible();
    await expect(
      canvas.getByRole('button', { name: 'Open image, Release poster' }),
    ).toBeVisible();
    await expect(players(canvasElement.ownerDocument)).toBe(0);
    await thumbnailsInside(canvasElement);
  },
};

// Every video draws as one 16:9 card 120 pt high, larger than an image tile.
export const VideoCardSize: Story = {
  play: async ({ canvas }: PlayContext): Promise<void> => {
    await settleLayout(layoutWidths.phone);

    for (const name of [recording, hosted]) {
      const box = canvas.getByRole('button', { name }).getBoundingClientRect();

      await expect(box.height).toBeCloseTo(120);
      await expect(box.width / box.height).toBeCloseTo(16 / 9, 1);
    }
  },
};

// A Server that could make no poster: the recording's own first frame draws, from a muted video that never plays.
export const FirstFrameWithoutPoster: Story = {
  decorators: [
    (Story): React.JSX.Element => (
      <FeedMediaContext
        value={{
          ...storyFeedMedia,
          useVideoPoster: (blob) => (blob ? null : undefined),
        }}
      >
        <Story />
      </FeedMediaContext>
    ),
  ],
  play: async ({ canvas }: PlayContext): Promise<void> => {
    const card = canvas.getByRole('button', { name: recording });
    const frame = card.querySelector('video');

    await expect(frame).toHaveAttribute('src', storyClipUri);
    await expect(frame).toHaveAttribute('preload', 'metadata');
    await expect(frame?.muted).toBe(true);
    await expect(frame?.autoplay).toBe(false);
    await waitFor(() => expect(frame?.readyState).toBeGreaterThanOrEqual(2), {
      timeout: 10_000,
    });
    await expect(frame?.paused).toBe(true);
    await expect(within(card).queryByText('Unavailable')).toBeNull();
    await expect(card).toBeEnabled();
  },
};

// An image on the web that cannot load keeps its name in its place and does not open.
export const UnloadableImage: Story = {
  play: async ({ canvas }: PlayContext): Promise<void> => {
    const missing = await canvas.findByRole(
      'button',
      { name: 'Throughput chart, image unavailable' },
      { timeout: 10_000 },
    );

    await expect(missing).toBeDisabled();
    await expect(canvas.getByText('Throughput chart')).toBeVisible();
    await expect(within(missing).getByText('Unavailable')).toBeVisible();
  },
};

export const OpensOnlineImageThroughServer = {
  play: async ({ canvas, canvasElement }: PlayContext): Promise<void> => {
    await settleLayout(layoutWidths.phone);

    const image = { name: 'Open image, Server fallback' };

    await waitFor(
      () => expect(canvas.getByRole('button', image)).toBeEnabled(),
      {
        timeout: 10_000,
      },
    );
    await userEvent.click(canvas.getByRole('button', image));

    const dialog = await within(canvasElement.ownerDocument.body).findByRole(
      'dialog',
      { name: 'Server fallback' },
    );

    await expect(
      within(dialog).getByRole('img', { name: 'Server fallback' }),
    ).toHaveAttribute('src', storyPosterUri);
  },
} satisfies Story;

export const LocalImagesOnPhone: Story = {
  args: imageAnswer,
  play: async ({ canvas, canvasElement }: PlayContext): Promise<void> => {
    await settleLayout(layoutWidths.phone);

    const unavailable = await canvas.findByRole('button', {
      name: 'Outside the Checkout, image unavailable',
    });

    await expect(unavailable).toBeDisabled();

    const [first, second, third, fourth] = [
      ...['Checkout', 'Other · 2.png', 'inline.png'].map((name) =>
        canvas.getByRole('button', { name: `Open image, ${name}` }),
      ),
      unavailable,
    ].map((tile) => tile.getBoundingClientRect());

    await expect(first?.right).toBeLessThan(second?.left ?? 0);
    await expect(third?.right).toBeLessThan(fourth?.left ?? 0);
    await expect(second?.bottom).toBeLessThan(third?.top ?? 0);
    await expect(first?.top).toBe(second?.top);
    await expect(third?.top).toBe(fourth?.top);
    await expect(first?.width).toBeCloseTo(second?.width ?? 0);
    await expect(third?.width).toBeCloseTo(fourth?.width ?? 0);
    await thumbnailsInside(canvasElement);
  },
};

// Pressing a recording opens one player, playing it; closing it leaves no player behind.
export const OpensOnePlayer: Story = {
  play: async ({ canvas, canvasElement }: PlayContext): Promise<void> => {
    const page = within(canvasElement.ownerDocument.body);

    await userEvent.click(canvas.getByRole('button', { name: recording }));

    const dialog = await page.findByRole('dialog', {
      name: 'checkout-flow.mov',
    });

    await waitFor(() => expect(dialog.querySelector('video')).toBeVisible());
    await expect(players(canvasElement.ownerDocument)).toBe(1);

    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(players(canvasElement.ownerDocument)).toBe(0));
  },
};

// A screen wake lock the browser would hand out, whose release a test can see.
class HeldWakeLock extends EventTarget implements WakeLockSentinel {
  public readonly released = false;
  public readonly type = 'screen';
  public onrelease = null;
  public readonly release = fn(async (): Promise<void> => {});
}

// An open video keeps the screen on, and lets it sleep again once closed.
export const KeepsScreenAwake: Story = {
  play: async ({ canvas }: PlayContext): Promise<void> => {
    const held = new HeldWakeLock();

    const request = spyOn(navigator.wakeLock, 'request').mockResolvedValue(
      held,
    );

    try {
      await userEvent.click(canvas.getByRole('button', { name: recording }));
      await waitFor(() => expect(request).toHaveBeenCalledWith('screen'));

      await userEvent.keyboard('{Escape}');
      await waitFor(() => expect(held.release).toHaveBeenCalledTimes(1));
    } finally {
      request.mockRestore();
    }
  },
};

// A video site's link opens its embedded player, in privacy-enhanced mode, and only once pressed.
export const OpensHostedPlayer: Story = {
  play: async ({ canvas, canvasElement }: PlayContext): Promise<void> => {
    const root = canvasElement.ownerDocument;

    await userEvent.click(canvas.getByRole('button', { name: hosted }));

    const frame = await waitFor(() => {
      const found = root.querySelector('iframe');

      if (!found) throw new Error('No hosted player yet');

      return found;
    });

    await expect(new URL(frame.src).host).toBe('www.youtube-nocookie.com');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(players(root)).toBe(0));
  },
};

// A screenshot the Agent named by its path opens in the image lightbox.
export const OpensLocalImage: Story = {
  play: async ({ canvas, canvasElement }: PlayContext): Promise<void> => {
    const page = within(canvasElement.ownerDocument.body);
    const name = 'Settings after the fix';

    await userEvent.click(
      canvas.getByRole('button', { name: `Open image, ${name}` }),
    );
    const dialog = await page.findByRole('dialog', { name });

    await waitFor(() => expect(dialog).toBeVisible());
    await expect(within(dialog).getByRole('img', { name })).toHaveAttribute(
      'src',
      storyPosterUri,
    );
  },
};
