import { settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type { JSX } from 'react';
import { expect, screen, waitFor } from 'storybook/test';
import {
  feedScrollId,
  scrollAwayFromEnd,
  scrolledToEnd,
} from '../../../features/feed/components/feed/feed-reader.mocks';
import type { SessionDetailViewProps } from './session-detail-view';
import {
  changedLongSession,
  changedSession,
  cleanSession,
  unreadSession,
} from './session-detail-view-changes-entry.mocks';
import { FramedSessionPreview } from './session-detail-view-framed.mocks';

const meta = {
  title: 'Tests/Screens/Sessions/Session/ChangesEntry',
  parameters: { screenPreview: true },
  args: { view: changedSession },
  render: ({ view }): JSX.Element => <FramedSessionPreview {...view} />,
} satisfies Meta<{ view: SessionDetailViewProps }>;

export default meta;

type Story = StoryObj<typeof meta>;

const changesName = {
  name: 'Changes, 24 files, 12,000 lines added, 400 removed',
};

const anyChanges = { name: /^Changes, / };

// A wide window's press selects the Inspector's Changes tab; a phone's opens the Changes sheet.
export const OpensTheInspectorChangesTabWide: Story = {
  beforeEach: (): Promise<void> => settleLayout('wide'),
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.queryByRole('tab', { name: 'Changes' })).toBeNull();
    await userEvent.click(await canvas.findByRole('button', changesName));
    await expect(
      await canvas.findByRole('tab', { name: 'Changes' }),
    ).toHaveAttribute('aria-selected', 'true');
    await waitFor(() =>
      expect(canvas.getByRole('tabpanel', { name: 'Changes' })).toBeVisible(),
    );
  },
};

export const OpensTheChangesSheetOnPhone: Story = {
  beforeEach: (): Promise<void> => settleLayout('phone'),
  play: async ({ canvas, userEvent }) => {
    await expect(screen.queryByRole('dialog', { name: 'Changes' })).toBeNull();
    await userEvent.click(await canvas.findByRole('button', changesName));
    await expect(
      await screen.findByRole('dialog', { name: 'Changes' }),
    ).toBeVisible();
  },
};

// With no changed files, or before the Checkout's changes are known, the Composer shows no Changes entry.
function hiddenWith(view: SessionDetailViewProps): Story {
  return {
    args: { view },
    play: async ({ canvas }) => {
      await canvas.findByRole('textbox');
      await expect(canvas.queryByRole('button', anyChanges)).toBeNull();
    },
  };
}

export const HiddenWithNoChanges = hiddenWith(cleanSession);

export const HiddenUntilTheChangesAreKnown = hiddenWith(unreadSession);

// Changes rides in the Composer's tray, so Jump to latest sits above the whole Composer, never over it.
export const SitsAboveTheComposer: Story = {
  args: { view: changedLongSession },
  beforeEach: (): Promise<void> => settleLayout('wide'),
  play: async ({ canvas }) => {
    const scroll = await canvas.findByTestId(feedScrollId);
    await waitFor(() => expect(scrolledToEnd(scroll)).toBe(true));
    const composer = await canvas.findByTestId('composer-column');
    const entry = await canvas.findByRole('button', changesName);
    await expect(composer).toContainElement(entry);
    await expect(
      canvas.queryByRole('button', { name: /^Jump to latest/ }),
    ).toBeNull();

    await scrollAwayFromEnd(canvas, scroll);
    const jump = await canvas.findByRole('button', { name: 'Jump to latest' });

    await expect(jump.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      composer.getBoundingClientRect().top,
    );
  },
};
