import { layoutWidths, settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { expect, waitFor, within } from 'storybook/test';
import {
  firstAgentId,
  NewSessionUsagePreview,
  secondAgentId,
  usageLimit,
  usageLimitsFixture,
} from '../../../../mocks/sessions/usage-limits.mocks';

const meta = {
  title: 'Tests/Screens/Sessions/New Session/Usage',
  parameters: { screenPreview: true },
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const usageLabel = 'Usage';

const fiveHour = usageLimit({
  id: 'five_hour',
  label: '5-hour limit',
  window: 'five_hour',
  used: 0.54,
});

const fable = usageLimit({
  id: 'fable',
  label: 'Weekly Fable limit',
  window: 'week',
  model: 'fable',
  used: 0.91,
});

const otherAgentFiveHour = usageLimit({
  id: 'five_hour',
  label: '5-hour limit',
  window: 'five_hour',
  used: 0.12,
});

const fixtureOf = (): ReturnType<typeof usageLimitsFixture> =>
  usageLimitsFixture({
    [firstAgentId]: [fiveHour, fable],
    [secondAgentId]: [otherAgentFiveHour],
  });

// New Session shows the chosen Agent's stored Usage limits at once, the most-used one on the trigger, and asks for nothing until the detail opens.
export const ShowsTheMostUsedLimitWithoutRefreshing: Story = {
  play: async ({ mount, canvasElement }) => {
    const fixture = fixtureOf();
    await mount(<NewSessionUsagePreview fixture={fixture} />);
    await settleLayout(layoutWidths.wide);
    const canvas = within(canvasElement);
    const trigger = await canvas.findByRole('button', { name: usageLabel });

    await expect(trigger).toHaveTextContent('91%');
    await expect(fixture.refreshes(firstAgentId)).toBe(0);
  },
};

// Each opening of the detail asks the Server once, the stored reading is on screen meanwhile, and the fresh one replaces it in place.
export const RefreshesEachTimeTheDetailOpens: Story = {
  play: async ({ mount, canvasElement, userEvent }) => {
    const fixture = fixtureOf();
    await mount(<NewSessionUsagePreview fixture={fixture} />);
    await settleLayout(layoutWidths.wide);
    const canvas = within(canvasElement);
    const trigger = await canvas.findByRole('button', { name: usageLabel });

    await userEvent.click(trigger);
    const panel = within(await within(document.body).findByRole('dialog'));
    await waitFor(() =>
      expect(panel.getByText('Weekly Fable limit')).toBeVisible(),
    );
    await expect(panel.getByText('91%')).toBeVisible();
    await waitFor(() => expect(fixture.refreshes(firstAgentId)).toBe(1));

    fixture.push(firstAgentId, [
      fiveHour,
      usageLimit({ ...fable, window: 'week', used: 0.95 }),
    ]);
    await waitFor(() => expect(panel.getByText('95%')).toBeVisible());
    await expect(panel.queryByText('91%')).toBeNull();
    await expect(fixture.refreshes(firstAgentId)).toBe(1);

    await userEvent.keyboard('{Escape}');
    await waitFor(() =>
      expect(within(document.body).queryByRole('dialog')).toBeNull(),
    );
    await userEvent.click(trigger);
    await within(document.body).findByRole('dialog');
    await waitFor(() => expect(fixture.refreshes(firstAgentId)).toBe(2));
  },
};

// Choosing another Agent shows that Agent's Usage limits, and opening the detail refreshes that Agent.
export const FollowsTheChosenAgent: Story = {
  play: async ({ mount, canvasElement, userEvent }) => {
    const fixture = fixtureOf();
    await mount(<NewSessionUsagePreview fixture={fixture} />);
    await settleLayout(layoutWidths.wide);
    const canvas = within(canvasElement);

    await expect(
      await canvas.findByRole('button', { name: usageLabel }),
    ).toHaveTextContent('91%');
    await userEvent.click(canvas.getByRole('button', { name: 'Switch Agent' }));
    await waitFor(() =>
      expect(
        canvas.getByRole('button', { name: usageLabel }),
      ).toHaveTextContent('12%'),
    );

    await userEvent.click(canvas.getByRole('button', { name: usageLabel }));
    await within(document.body).findByRole('dialog');
    await waitFor(() => expect(fixture.refreshes(secondAgentId)).toBe(1));
    await expect(fixture.refreshes(firstAgentId)).toBe(0);
  },
};
