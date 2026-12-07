import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { expect, userEvent } from 'storybook/test';
import {
  TwoServerScheduledPreview,
  twoServerScheduleFixture,
} from '../../../mocks/scheduled/two-server-scheduled.mocks';
import { firstSchedule } from './scheduled-fixtures';

const meta = {
  title: 'Tests/Screens/Scheduled/ScheduledListScreen',
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

// The rail counts Schedules on every Server, so each Server's Schedules are under a tab of their own, as Sessions are.
export const ListsEachServersSchedulesUnderItsTab: Story = {
  render: () => (
    <TwoServerScheduledPreview fixture={twoServerScheduleFixture()} />
  ),
  play: async ({ canvas }) => {
    const own = await canvas.findByRole('tab', { name: /^This computer/ });
    const mini = canvas.getByRole('tab', { name: /^Mac mini/ });

    await expect(own).toHaveAttribute('aria-selected', 'true');
    await expect(await canvas.findByText('No Schedules')).toBeVisible();
    await expect(canvas.queryByText(firstSchedule.name)).toBeNull();

    await userEvent.click(mini);

    await expect(mini).toHaveAttribute('aria-selected', 'true');
    await expect(await canvas.findByText(firstSchedule.name)).toBeVisible();
  },
};
