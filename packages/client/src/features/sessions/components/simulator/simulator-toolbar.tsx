import { Button } from '@repo/kit/primitives/actions/button';
import { Text } from '@repo/kit/primitives/content/text';
import {
  Menu,
  MenuTrigger,
  type MenuAction,
} from '@repo/kit/primitives/overlays/menu';
import type { ReactElement } from 'react';
import { View } from 'react-native';
import { backendHeading, backendRows } from './simulator-backend-rows';
import {
  deviceIcon,
  deviceRows,
  outsideShutdowns,
  type DeviceRow,
} from './simulator-device-rows';
import type { SessionSimulator } from './simulator-types';

// A held device or a spare: two lines. The status dot sits on the row's icon; system menus draw the title and subtitle alone.
function RowText({
  title,
  detail,
}: Pick<DeviceRow, 'title' | 'detail'>): ReactElement {
  return (
    <View className="min-w-0 flex-1">
      <Text numberOfLines={1}>{title}</Text>
      <Text role="secondary" tone="muted" numberOfLines={1}>
        {detail}
      </Text>
    </View>
  );
}

function deviceActions({
  status,
  onSelect,
}: Pick<SessionSimulator, 'status' | 'onSelect'>): MenuAction[] {
  return deviceRows(status).map((row) => {
    const { id, title, detail, family, selected, divided } = row;

    return {
      id,
      label: title,
      icon: deviceIcon(family),
      iconInCheckPlace: true,
      ...(row.mark !== 'none' && {
        iconBadge: row.mark === 'current' ? 'solid' : 'ring',
      }),
      subtitle: detail,
      selected,
      ...(divided && { section: {} }),
      content:
        detail === undefined ? (
          <View className="min-w-0 flex-1">
            <Text numberOfLines={1}>{title}</Text>
          </View>
        ) : (
          <RowText {...row} />
        ),
      onPress: () => onSelect(id),
    };
  });
}

const backendActions = ({
  status,
  onUseBackend,
}: SessionSimulator): MenuAction[] =>
  backendRows(status).map(({ backend, label, selected }, index) => ({
    id: `backend-${backend}`,
    label,
    selected,
    ...(index === 0 && { section: { title: backendHeading } }),
    onPress: () => onUseBackend?.(backend),
  }));

// The Simulator Backends lead, as a Mac's device list can run past the menu's end; then the devices of the one in use.
function pickerActions(simulator: SessionSimulator): MenuAction[] {
  const backends = backendActions(simulator);
  const devices = deviceActions(simulator);

  if (backends.length === 0) return devices;

  return [
    ...backends,
    ...devices.map((device, index) =>
      index === 0 ? { ...device, section: {} } : device,
    ),
  ];
}

// The chip above the preview names the open device as its checked row does, so the two always agree.
function DeviceChip({
  simulator,
}: {
  simulator: SessionSimulator;
}): ReactElement {
  const { status } = simulator;
  const open = deviceRows(status).find(({ selected }) => selected);

  return (
    <Menu
      accessibilityLabel="Device"
      align="start"
      trigger={
        <MenuTrigger
          label={open ? open.title : 'Choose a device'}
          icon={deviceIcon(open?.family)}
        />
      }
      actions={pickerActions(simulator)}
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
    /*
     * A Simulator booted outside Argo holds a place at this Mac's cap, and Argo never shuts one down itself (ADR-0074), so the
     * person makes room here.
     */
    ...outsideShutdowns(status).map(
      ({ udid: outside, label, tone }, index) => ({
        label,
        tone,
        icon: 'power' as const,
        ...(index === 0 && { section: {} }),
        onPress: () => onShutdown(outside),
      }),
    ),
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
