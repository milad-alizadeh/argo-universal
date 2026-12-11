import { drawsPluginWire } from '@repo/contracts/plugins/kit';
import type {
  AddOnlySlotId,
  SlotItems,
  SlotItemsInput,
} from '@repo/contracts/plugins/wire';
import type { RpcConnection } from '../../rpc';
import { fillsSlot } from '../discovery/plugin-contributions';
import type { PluginServiceDeps } from '../located-plugins';
import { startOrderedPlugins } from '../plugin-order';
import { watchSlotItems, type Contributors } from './slot-items';

type Failed = Contributors['failed'];

// A contribution left out is reported like any other Plugin failure, once per Plugin, Slot and reason.
export const failedOf =
  ({ pluginRuntime }: PluginServiceDeps): Failed =>
  (pluginId, slotId, reason) =>
    pluginRuntime.contributionFailed({ pluginId, slotId, reason });

// The Plugins that fill the Slot, started in Slot order if they were not running.
export async function fillingPlugins(
  deps: PluginServiceDeps,
  slot: { slotId: AddOnlySlotId },
): Promise<string[]> {
  const { running } = await startOrderedPlugins(deps, ({ plugin }) =>
    fillsSlot(plugin, slot),
  );

  return running;
}

// What a list calls back: a contribution left out is reported, and Plugins that fill the Slot are started when asked.
const hooksOf = (
  deps: PluginServiceDeps,
  input: SlotItemsInput,
): Pick<Contributors, 'failed' | 'start' | 'enabled'> => ({
  failed: failedOf(deps),
  enabled: (pluginId): boolean => deps.pluginSettings.enabled(pluginId),
  start: async (): Promise<void> => {
    await fillingPlugins(deps, input);
  },
});

/*
 * One list's Plugin items for an items Slot, merged and limited for the App's surface (ADR-0035).
 * When no Plugin declares the Slot nothing is started and nothing reaches the Plugin host; an App
 * below the wire minimum gets no Plugin items.
 */
export async function* slotItemsFor(
  deps: PluginServiceDeps,
  input: SlotItemsInput,
  connection: RpcConnection,
): AsyncGenerator<SlotItems> {
  const { surface, signal } = connection;

  const pluginIds = drawsPluginWire(surface)
    ? await fillingPlugins(deps, input)
    : [];

  if (!pluginIds.length) return yield {};

  const contributors = { pluginIds, input, surface, ...hooksOf(deps, input) };

  yield* watchSlotItems(deps.pluginRuntime.items, contributors, signal);
}
