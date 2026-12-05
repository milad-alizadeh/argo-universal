import type { SimulatorDevice } from '@repo/contracts';
import { Button } from '@repo/kit/primitives/actions/button';
import { Text } from '@repo/kit/primitives/content/text';
import {
  Menu,
  MenuTrigger,
  type MenuAction,
} from '@repo/kit/primitives/overlays/menu';
import type { ReactElement } from 'react';
import { View } from 'react-native';
import type { SessionSimulator } from './simulator-types';

function deviceTitle({ name, modelName, iosVersion }: SimulatorDevice): string {
  const title =
    modelName && modelName !== name ? `${name} · ${modelName}` : name;

  return iosVersion ? `${title} · iOS ${iosVersion}` : title;
}

// Booted devices come first, in the order the Server lists them.
function deviceActions({
  status,
  onSelect,
}: Pick<SessionSimulator, 'status' | 'onSelect'>): MenuAction[] {
  return status.devices.map((device) => {
    const label = deviceTitle(device);

    return {
      label,
      icon: device.family === 'ipad' ? 'ipad' : 'phone',
      selected: device.udid === status.selected,
      content: (
        <View className="flex-1">
          <Text numberOfLines={1}>{label}</Text>
        </View>
      ),
      onPress: () => onSelect(device.udid),
    };
  });
}

// The chip above the preview: iPhone and iPad together, booted first.
function DeviceChip({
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
          label={open ? deviceTitle(open) : 'Choose a device'}
          icon={open?.family === 'ipad' ? 'ipad' : 'phone'}
        />
      }
      actions={deviceActions(simulator)}
    />
  );
}

function moreActions({
  status,
  onShutdown,
  onRebuildNative,
  onHandBack,
}: SessionSimulator): MenuAction[] {
  const udid = status.selected;
  const open = status.devices.find((device) => device.udid === udid);

  return [
    ...((status.streaming ?? status.phase?.kind === 'live') &&
    status.control === 'person'
      ? [
          {
            label: 'Hand back to Agent',
            icon: 'hand' as const,
            onPress: onHandBack,
          },
        ]
      : []),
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
  compact,
}: {
  simulator: SessionSimulator;
  compact?: boolean;
}): ReactElement {
  const actions = moreActions(simulator);

  return (
    <View
      className={`min-w-0 flex-row items-center gap-2 ${compact ? 'px-2 py-2' : 'min-h-8 px-3'}`}
    >
      <View className="min-w-0 shrink">
        <DeviceChip simulator={simulator} />
      </View>
      <View className="min-w-0 flex-1">
        {simulator.status.build === 'installed' && (
          <Text role="secondary" tone="muted" numberOfLines={1}>
            Installed build
          </Text>
        )}
      </View>
      {(simulator.status.streaming ??
        simulator.status.phase?.kind === 'live') &&
        simulator.status.control === 'agent' && (
          <Button
            label="Take control"
            icon="hand"
            variant="text"
            size="xs"
            onPress={simulator.onTakeControl}
          />
        )}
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
