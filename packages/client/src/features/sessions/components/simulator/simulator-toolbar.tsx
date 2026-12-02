import type { SimulatorDevice } from '@repo/contracts';
import { Text } from '@repo/kit/primitives/content/text';
import {
  Menu,
  MenuTrigger,
  type MenuAction,
} from '@repo/kit/primitives/overlays/menu';
import type { ReactElement } from 'react';
import { View } from 'react-native';
import type { SessionSimulator } from './simulator-types';

const familyTitle = { iphone: 'iPhone', ipad: 'iPad' } as const;

// Booted devices first, as the Server lists them; each family is a headed section.
function deviceActions({
  status,
  onSelect,
}: Pick<SessionSimulator, 'status' | 'onSelect'>): MenuAction[] {
  return status.devices.map((device) => ({
    label: device.name,
    icon: device.family === 'ipad' ? 'ipad' : 'phone',
    selected: device.udid === status.selected,
    count: deviceState(device, status.selected),
    section: { title: familyTitle[device.family] },
    onPress: () => onSelect(device.udid),
  }));
}

const deviceState = (
  device: SimulatorDevice,
  selected: string | null,
): string => {
  if (device.udid === selected) return 'Selected';

  return device.booted ? 'Running' : 'Off';
};

// The chip above the preview: iPhone and iPad together, booted first.
export function DeviceChip({
  simulator,
}: {
  simulator: SessionSimulator;
}): ReactElement {
  const { status } = simulator;
  const open = status.devices.find(({ udid }) => udid === status.selected);

  return (
    <Menu
      accessibilityLabel="Device"
      align="start"
      trigger={
        <MenuTrigger
          label={open?.name ?? 'Choose a device'}
          icon={open?.family === 'ipad' ? 'ipad' : 'phone'}
        />
      }
      actions={deviceActions(simulator)}
    />
  );
}

// Rebuild native, then Shut down device. Shutting down is named for the device and never says Stop.
function moreActions({
  status,
  onShutdown,
  onRebuildNative,
}: SessionSimulator): MenuAction[] {
  const udid = status.selected;
  const open = status.devices.find((device) => device.udid === udid);

  return [
    ...(onRebuildNative
      ? [
          {
            label: 'Rebuild native',
            icon: 'retry' as const,
            onPress: onRebuildNative,
          },
        ]
      : []),
    ...(udid
      ? [
          {
            label: 'Shut down device',
            icon: 'power' as const,
            disabled: !open?.booted,
            onPress: () => onShutdown(udid),
          },
        ]
      : []),
  ];
}

export function SimulatorToolbar({
  simulator,
}: {
  simulator: SessionSimulator;
}): ReactElement {
  const actions = moreActions(simulator);

  return (
    <View className="flex-row items-center gap-2 px-2 py-2">
      <DeviceChip simulator={simulator} />
      {simulator.status.build === 'installed' && (
        <Text role="secondary" tone="muted" numberOfLines={1}>
          Installed build
        </Text>
      )}
      <View className="flex-1" />
      {actions.length > 0 && (
        <Menu
          accessibilityLabel="Device actions"
          align="end"
          trigger={<MenuTrigger label="More" icon="more" iconOnly />}
          actions={actions}
        />
      )}
    </View>
  );
}
