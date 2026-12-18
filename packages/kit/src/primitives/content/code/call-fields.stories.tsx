import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import {
  CallDivider,
  CallFailure,
  CallField,
  CallFields,
  CallFooter,
} from './call-fields';

const copyLabels = { copy: 'Copy', copied: 'Copied' };

const meta = {
  title: 'Design System/Primitives/Content/CallFields',
  component: CallFields,
  // Each story composes the pieces in a render, so there are no props for Controls or a props table to read.
  tags: ['!autodocs'],
  args: { children: null },
} satisfies Meta<typeof CallFields>;

export default meta;

type Story = StoryObj<typeof meta>;

// Fields above a hairline, the result below it, and the quiet footer.
export const Fields: Story = {
  render: () => (
    <CallFields>
      <CallField label="Item" value="3f1c9a7e-55b2-4d0e-9a41-0c7d2e8b6f13" />
      <CallDivider />
      <CallField label="Name" value="A short name" />
      <CallField label="Count" value="12" />
      <CallFooter
        name="item.get"
        duration="1.4 s"
        json="{}"
        copyLabels={copyLabels}
      />
    </CallFields>
  ),
};

// A failure on a tinted rule: its word beside the mark, then its message as prose.
export const Failure: Story = {
  render: () => (
    <CallFields failed>
      <CallField label="Item" value="42" />
      <CallFailure
        status="Failed"
        message="The item could not be read because another task holds it. Try again once that task ends."
      />
      <CallFooter
        name="item.get"
        duration="2.1 s"
        json="{}"
        copyLabels={copyLabels}
      />
    </CallFields>
  ),
};
