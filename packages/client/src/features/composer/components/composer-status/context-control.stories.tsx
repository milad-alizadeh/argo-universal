import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { ContextControl } from './context-control';
import {
  dumbZoneContext,
  emptyPhoneContext,
  fullContext,
  phoneContext,
  smartZoneContext,
} from './context-control-fixtures';

const meta = {
  title: 'Composer/ContextControl',
  component: ContextControl,
  args: smartZoneContext,
  argTypes: {
    context: { control: false },
    disabled: { control: 'boolean' },
    // The desktop trigger names the control and its token counts; a phone's button is the ring alone.
    wide: { control: 'boolean' },
  },
} satisfies Meta<typeof ContextControl>;

export default meta;

type Story = StoryObj<typeof meta>;

// Barely used: a short arc from the top, in green.
export const SmartZone: Story = { args: smartZoneContext };

// Mostly used: the arc has grown clockwise through yellow into orange.
export const DumbZone: Story = { args: dumbZoneContext };

// A full window: the arc goes all the way round and ends in red.
export const Full: Story = { args: fullContext };

// A phone's button is the ring alone: the ring is the button's own edge, with no second circle inside it.
export const Phone: Story = { args: phoneContext };

// Nothing used yet: no arc, since a zero-length dash with a round cap would still paint a dot.
export const PhoneEmpty: Story = { args: emptyPhoneContext };
