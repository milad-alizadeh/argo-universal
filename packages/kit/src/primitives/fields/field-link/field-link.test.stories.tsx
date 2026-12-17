import type {
  Decorator,
  Meta,
  StoryObj,
} from '@storybook/react-native-web-vite';
import type * as React from 'react';
import { expect, fn, userEvent } from 'storybook/test';
import { FieldGroup } from '#primitives/fields/field-group';
import { FieldLink } from './field-link';

const inFieldGroupSection: Decorator = (Story): React.JSX.Element => (
  <FieldGroup>
    <FieldGroup.Section title="Section">
      <Story />
    </FieldGroup.Section>
  </FieldGroup>
);

const meta = {
  title: 'Tests/Design System/Primitives/Forms/FieldLink',
  component: FieldLink,
  args: { title: 'Licences', onPress: fn() },
  decorators: [inFieldGroupSection],
} satisfies Meta<typeof FieldLink>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Presses: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByText('Licences'));
    await expect(args.onPress).toHaveBeenCalledTimes(1);
  },
};

export const ShowsItsValue: Story = {
  args: { title: 'Projects', value: '3' },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('3')).toBeVisible();
  },
};

export const LinkIsALinkWithAChevron: Story = {
  play: async ({ canvas }) => {
    const row = canvas.getByRole('link', { name: 'Licences' });
    await expect(row.querySelector('svg')).not.toBeNull();
  },
};

export const ActionIsAButtonWithoutAChevron: Story = {
  args: { title: 'Photos', action: true },
  play: async ({ canvas, userEvent, args }) => {
    const row = canvas.getByRole('button', { name: 'Photos' });
    await expect(canvas.queryByRole('link')).toBeNull();
    await expect(row.querySelector('svg')).toBeNull();
    await userEvent.click(row);
    await expect(args.onPress).toHaveBeenCalledTimes(1);
  },
};

export const ActionWithoutAnIconKeepsItsValue: Story = {
  args: { title: 'Sort', value: 'Newest', action: true },
  play: async ({ canvas }) => {
    const row = canvas.getByRole('button', { name: 'Sort, Newest' });

    await expect(canvas.getByText('Newest')).toBeVisible();
    await expect(row.querySelector('svg')).toBeNull();
  },
};

// A long value gives way before the title does, in a list pane as narrow as the Settings list's (#1750).
export const LongValueLeavesTheTitleWhole: Story = {
  args: { title: 'Connection', value: 'This Mac, available, over the network' },
  decorators: [
    (Story): React.JSX.Element => (
      <div style={{ width: 312 }}>
        <FieldGroup>
          <FieldGroup.Section>
            <Story />
          </FieldGroup.Section>
        </FieldGroup>
      </div>
    ),
  ],
  play: async ({ canvas }) => {
    const title = canvas.getByText('Connection');

    await expect(title.scrollWidth).toBeLessThanOrEqual(title.clientWidth);
  },
};

export const DisabledDoesNothing: Story = {
  args: { title: 'Goal', action: true, disabled: true },
  play: async ({ canvas, args }) => {
    const row = canvas.getByRole('button', { name: 'Goal' });
    // pointerEventsCheck is a setup option, not a click option. It is switched off so a row that swallows the press, rather than one the browser refuses, is what is tested.
    const user = userEvent.setup({ pointerEventsCheck: 0 });

    await user.click(row);
    await expect(args.onPress).not.toHaveBeenCalled();
  },
};

// A destructive row is still a button, and presses like any other action row.
export const DestructivePresses: Story = {
  args: { title: 'Unpair', action: true, destructive: true },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Unpair' }));
    await expect(args.onPress).toHaveBeenCalledTimes(1);
  },
};

// The row's name reads the value; the ring beside it only draws it, so assistive technology hears the share once.
export const RingIsReadOnceThroughTheValue: Story = {
  args: { title: 'Storage', value: '54%', ring: { percent: 54 } },
  play: async ({ canvas }) => {
    const row = canvas.getByRole('link', { name: 'Storage, 54%' });

    await expect(row).toBeVisible();
    await expect(canvas.queryByRole('progressbar')).toBeNull();
    await expect(row.querySelectorAll('svg circle')).toHaveLength(2);
  },
};
