import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type { SessionPanels } from '#features/sessions';
import { PhoneTerminal } from './session-phone-terminal';
import {
  shellTerminal,
  shellTerminalActions,
} from './session-shell-terminal-fixtures';
import { runTabKey, shellTabKey } from './session-terminal-keys';

const panels = (shown: string): SessionPanels => ({
  state: { tabs: [shown], shown },
  toggle: (): void => {},
  select: (): void => {},
  close: (): void => {},
  request: (): void => {},
  reopen: (): void => {},
  hide: (): void => {},
});

// The Terminal a phone shows full screen in the Feed's place, named by its picker.
const meta = {
  title: 'Screens/Sessions/Session/PhoneTerminal',
  // A screen part whose props are Session controls, which docgen cannot read.
  tags: ['!autodocs'],
  parameters: { screenPreview: true },
  component: PhoneTerminal,
  args: {
    controls: shellTerminalActions,
    panels: panels(runTabKey('web')),
    tabKey: runTabKey('web'),
  },
} satisfies Meta<typeof PhoneTerminal>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Run: Story = {};

export const Shell: Story = {
  args: {
    panels: panels(shellTabKey(shellTerminal.id)),
    tabKey: shellTabKey(shellTerminal.id),
  },
};
