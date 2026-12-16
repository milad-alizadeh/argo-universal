import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type { ReactElement } from 'react';
import { SessionColumn } from '#lib/product/session-column';
import { sharedControls } from './composer-control-comparison-fixtures';
import {
  CompactMenuSurface as CompactMenuSurfaceFixture,
  ComposerControlComparison,
} from './composer-control-comparison.mocks';

const meta = {
  title: 'Composer/ComposerControlComparison',
  component: ComposerControlComparison,
  decorators: [
    (Story): ReactElement => (
      <SessionColumn>
        <Story />
      </SessionColumn>
    ),
  ],
  parameters: { previewPadding: false },
  argTypes: {
    configuration: { control: false },
    status: { control: false },
    entries: { control: false },
    disabled: { control: 'boolean' },
  },
} satisfies Meta<typeof ComposerControlComparison>;

export default meta;

type Story = StoryObj<typeof meta>;

export const SharedControls: Story = { args: sharedControls };

/* The render gate audits fill and exterior pixels at the compact viewport. */
export const CompactMenuSurface: Story = {
  args: sharedControls,
  globals: { mode: 'light', viewport: { value: 'phone' } },
  render: CompactMenuSurfaceFixture,
};
