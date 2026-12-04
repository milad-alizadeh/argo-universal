import { operations } from '@repo/contracts/operations';
import { eachLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type { JSX } from 'react';
import { View } from 'react-native';
import { expect, fn, userEvent } from 'storybook/test';
import { startedSessionFixtures } from './started-session-rows-fixtures';
import { WithStartedSessionRows } from './started-session-rows.mocks';
import rowsMeta, { AsToolCalls } from './started-session-rows.stories';

const openSession = fn();

const meta = {
  ...rowsMeta,
  title: 'Tests/Feed/StartedSessionRows',
  decorators: [
    (Story): JSX.Element => (
      <WithStartedSessionRows onSelect={openSession}>
        <View className="w-full max-w-column p-4">
          <Story />
        </View>
      </WithStartedSessionRows>
    ),
  ],
  beforeEach: (): void => {
    openSession.mockClear();
  },
} satisfies Meta<typeof rowsMeta.component>;

export default meta;

type Story = StoryObj<typeof meta>;

const sessions = startedSessionFixtures.map(({ session }) => session);

// Every Session started together draws as its Sessions list row, in the order they started.
export const DrawsEachStartedSession: Story = {
  play: async ({ canvas }) =>
    eachLayout(async () => {
      const labels = canvas
        .getAllByRole('button')
        .map((row) => row.getAttribute('aria-label'));

      await expect(labels).toEqual(
        sessions.map(({ title }) => expect.stringContaining(title)),
      );
    }),
};

// Pressing a row opens that Session.
export const PressOpensTheSession: Story = {
  play: async ({ canvas }) => {
    const [, needsInput] = sessions;

    if (!needsInput) throw new Error('Needs a second Session');

    await userEvent.click(
      canvas.getByRole('button', { name: new RegExp(needsInput.title) }),
    );

    await expect(openSession).toHaveBeenCalledWith(needsInput.sessionId);
  },
};

// Where the App draws no Session rows, each start draws as its Tool call and no Session row shows.
export const FallsBackToTheCalls: Story = {
  ...AsToolCalls,
  play: async ({ canvas }) => {
    await expect(
      canvas.getAllByText(operations['session.new'].label),
    ).toHaveLength(sessions.length);

    for (const { title } of sessions)
      await expect(canvas.queryByText(title)).toBeNull();
  },
};
