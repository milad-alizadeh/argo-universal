import { expect, waitFor, within } from 'storybook/test';
import { drawnFeedItems } from '../../src/features/feed/components/drawn-feed-item';
import { entryKey } from '../../src/features/feed/components/feed/feed-entry';
import { scrolledToEnd } from '../../src/features/feed/components/feed/feed-reader.mocks';
import {
  type FeedAnchor,
  scrollMemory,
} from '../../src/features/feed/components/feed/feed-scroll-memory';
import {
  longSession,
  runningSession,
} from '../../src/screens/sessions/$id/session-detail-view.mocks';
import { feedScrollTestId, type Story } from './session-view-story.test.mocks';

// A long-press preview draws the Feed alone: no Composer to type into.
export const previewShowsTheFeedAlone: Story = {
  args: { view: { state: 'open', ...runningSession, preview: true } },
  play: async ({ canvas }) => {
    const feed = await canvas.findByTestId(feedScrollTestId);
    await expect(await within(feed).findByRole('status')).toBeVisible();
    await expect(canvas.queryByRole('textbox', { name: 'Message' })).toBeNull();
  },
};

const sessionId = 'session-preview-with-saved-position';

function olderAnchor(): FeedAnchor {
  const first = drawnFeedItems(longSession.feed.items)[0];

  if (!first) throw new Error('The long Feed needs a first visible row.');

  return { key: entryKey(first), offset: 0 };
}

export const previewOpensAtLatest: Story = {
  args: {
    view: {
      state: 'open',
      ...longSession,
      feed: { ...longSession.feed, sessionId },
      preview: true,
    },
  },
  beforeEach: () => {
    scrollMemory.write(sessionId, olderAnchor());

    return () => scrollMemory.write(sessionId, null);
  },
  play: async ({ canvas }) => {
    const feed = await canvas.findByTestId(feedScrollTestId);
    await waitFor(async () => {
      await expect(feed.scrollHeight).toBeGreaterThan(feed.clientHeight);
      await expect(scrolledToEnd(feed)).toBe(true);
    });

    await expect(scrollMemory.read(sessionId)).toEqual(olderAnchor());
  },
};
