import { layoutWidths, settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type * as React from 'react';
import { View } from 'react-native';
import { expect, fn, within } from 'storybook/test';
import { SettingsListView } from './settings-list-view';

const onSelect = fn();

const onThemeChange = fn();

const meta = {
  title: 'Tests/Screens/Settings/Status',
  component: SettingsListView,
  args: {
    projectCount: 1,
    agentCount: 0,
    accountState: 'GitHub',
    onSelect,
    onThemeChange,
  },
  render: (args): React.JSX.Element => (
    <View className="h-175 w-full">
      <SettingsListView {...args} />
    </View>
  ),
  beforeEach: (): void => {
    onSelect.mockClear();
  },
} satisfies Meta<typeof SettingsListView>;

export default meta;

type Story = StoryObj<typeof meta>;

type Unavailable = 'loading' | 'disconnected';

const serverPages = (width: number): string[] => [
  'Projects',
  'Agents',
  'Accounts',
  ...(width === layoutWidths.wide ? ['Devices'] : []),
];

const connectionNames: Record<Unavailable, string> = {
  loading: 'Connection, Connecting…',
  disconnected: 'Connection, Disconnected',
};

function unavailable(status: Unavailable, width: number): Story {
  return {
    args: { status },
    play: async ({ canvas, userEvent }) => {
      await settleLayout(width);

      for (const title of serverPages(width)) {
        const row = canvas.getByRole('link', {
          name: new RegExp(`^${title}(?:,|$)`),
        });

        await expect(row).toHaveAttribute('aria-disabled', 'true');
        await expect(row).not.toHaveAccessibleName(
          /, (?:Connecting…|Disconnected)$/,
        );
      }

      await expect(onSelect).not.toHaveBeenCalled();

      const connection = canvas.getByRole('link', {
        name: connectionNames[status],
      });

      connection.focus();
      await expect(connection).toHaveFocus();
      await userEvent.keyboard('{Enter}');
      await expect(onSelect).toHaveBeenLastCalledWith('/settings/connection');
      // The theme is this Device's own, so it stays choosable without the Server.
      await expect(
        canvas.getByRole('button', { name: 'Appearance' }),
      ).toBeEnabled();
      await expect(canvas.queryByText(/Loading Server/)).toBeNull();
      await expect(canvas.queryByText(/reconnect/)).toBeNull();
    },
  };
}

export const LoadingPhone = unavailable('loading', layoutWidths.phone);

export const LoadingWide = unavailable('loading', layoutWidths.wide);

export const DisconnectedPhone = unavailable(
  'disconnected',
  layoutWidths.phone,
);

export const DisconnectedWide = unavailable('disconnected', layoutWidths.wide);

// Counts the Server has not sent yet never read as 0.
export const CountsBeforeTheServerAnswers: Story = {
  args: { status: 'ready', projectCount: undefined, agentCount: undefined },
  play: async ({ canvas }) => {
    await settleLayout('phone');

    for (const title of ['Projects', 'Agents'])
      await expect(
        canvas.getByRole('link', { name: `${title}, …` }),
      ).toBeVisible();
  },
};

export const DisconnectedBeforeTheServerAnswers: Story = {
  args: {
    status: 'disconnected',
    projectCount: undefined,
    agentCount: undefined,
  },
  play: async ({ canvas }) => {
    await settleLayout('phone');

    for (const title of ['Projects', 'Agents'])
      await expect(
        canvas.getByRole('link', { name: title }),
      ).toBeInTheDocument();
  },
};

export const DisconnectedKeepsLastCounts: Story = {
  args: { status: 'disconnected' },
  play: async ({ canvas }) => {
    await settleLayout('phone');
    await expect(
      canvas.getByRole('link', { name: 'Projects, 1' }),
    ).toBeInTheDocument();
    await expect(
      canvas.getByRole('link', { name: 'Agents, 0' }),
    ).toBeInTheDocument();
  },
};

// A wide window's sidebar draws the Connection's dot before the words it colours, as a Server's dot leads its name.
export const ConnectionDotLeadsItsWords: Story = {
  args: { status: 'disconnected' },
  play: async ({ canvas }) => {
    await settleLayout(layoutWidths.wide);

    const row = canvas.getByRole('link', {
      name: connectionNames.disconnected,
    });

    const dot = row.querySelector('[aria-label="Disconnected"]');
    const words = within(row).getByText('Disconnected');

    await expect(dot).not.toBeNull();
    await expect(
      dot &&
        dot.getBoundingClientRect().right <= words.getBoundingClientRect().left,
    ).toBe(true);
  },
};
