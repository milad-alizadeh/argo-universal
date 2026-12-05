import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { expect, userEvent, waitFor } from 'storybook/test';
import {
  pairingFixture,
  PushRegistrationPreview,
  token,
} from './push-registration.mocks';

const meta = { title: 'Tests/Notifications/PushRegistration' } satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

export const ResendsBadgeModeWhenTheOldServerReconnects: Story = {
  play: async ({ mount, canvas }) => {
    const fixture = pairingFixture();
    const singleServer = { token, badgeEnabled: true };
    await mount(<PushRegistrationPreview fixture={fixture} />);
    await waitFor(() => expect(fixture.calls).toEqual([singleServer]));

    await fixture.watch.connect('offline');

    await userEvent.click(
      await canvas.findByRole('button', { name: 'Pair second Server' }),
    );
    await expect(canvas.getByText('Multiple Servers')).toBeVisible();
    await expect(fixture.calls).toHaveLength(1);

    await fixture.watch.connect('open');
    await waitFor(() =>
      expect(fixture.calls).toEqual([
        singleServer,
        { token, badgeEnabled: false },
      ]),
    );
  },
};
