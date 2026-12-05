import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { expect, fn } from 'storybook/test';
import { BlockedDesktopPreview } from './notifications-detail-screen.stories';

const meta = { title: 'Tests/Screens/Settings/Notifications' } satisfies Meta;

export default meta;

export const BlockedDesktopCanOpenSystemSettings: StoryObj<typeof meta> = {
  play: async ({ mount, canvas, userEvent }) => {
    const open = fn<() => void>();
    await mount(<BlockedDesktopPreview openSystemSettings={open} />);

    await expect(canvas.getByText('Desktop delivery')).toBeVisible();
    await expect(canvas.getByText('Unavailable')).toBeVisible();
    await userEvent.click(
      canvas.getByRole('link', { name: 'Open system settings' }),
    );
    await expect(open).toHaveBeenCalledOnce();
  },
};
