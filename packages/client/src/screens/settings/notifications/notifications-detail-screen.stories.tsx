import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type { ReactElement } from 'react';
import { DeviceNotificationsContext } from '#features/notifications';
import { NotificationsDetailScreen } from './notifications-detail-screen';

const meta = {
  title: 'Screens/Settings/Notifications',
  parameters: { screenPreview: true },
} satisfies Meta;

export default meta;

const ignore = (): void => {};

export function BlockedDesktopPreview({
  openSystemSettings = ignore,
}: {
  openSystemSettings?: () => void;
}): ReactElement {
  return (
    <DeviceNotificationsContext.Provider
      value={{
        settings: {
          enabled: true,
          permission: 'Blocked',
          busy: false,
          choose: ignore,
          openSystemSettings,
        },
        delivery: { kind: 'desktop-unavailable' },
      }}
    >
      <NotificationsDetailScreen />
    </DeviceNotificationsContext.Provider>
  );
}

export const BlockedDesktop: StoryObj<typeof meta> = {
  render: () => <BlockedDesktopPreview />,
};
