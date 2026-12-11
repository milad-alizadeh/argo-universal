import { z } from 'zod';

export {
  AddOnlySlotId,
  addOnlySlots,
  itemsSlotEntry,
  mergedItems,
  replaceableSlots,
  slotSchemas,
  ReplaceableSlotId,
  SessionRowItem,
  SessionBarItem,
  SlotId,
  SlotItems,
  SlotItemsInput,
  itemsSlot,
  ProjectDetailsItem,
  projectDetailsRowLimit,
  projectDetailsSlotId,
  sessionBarSlotId,
  sessionChangesSlotId,
  sessionRowSlotId,
  linkMarkSlotId,
  sessionComparisonSlotId,
  SessionComparisonItem,
  LinkMarkItem,
  slotItemsListLimit,
  slotRegistry,
  withContexts,
  type AnyItemsSlot,
  type ItemsContext,
  type ItemsSlotItem,
  type SlotContextOf,
  type SlotInputOf,
  type SlotLimit,
} from '#plugin-wire-slot';

import { WireJson } from '#plugin-wire-json';

export { WireJson, wireJsonOf } from '#plugin-wire-json';

export { LoaderRequest } from '#plugin-page-address';

export { PluginOperationCall } from '#plugin-operations';

export interface WireNode {
  type: string;
  key: string;
  props: Record<string, WireJson>;
  children: WireNode[];
  slots: Record<string, WireNode[]>;
}

export const WireNode: z.ZodType<WireNode> = z.lazy(() =>
  z.strictObject({
    type: z.string().min(1),
    key: z.string(),
    props: z.record(z.string(), WireJson),
    children: z.array(WireNode),
    slots: z.record(z.string(), z.array(WireNode)),
  }),
);

export {
  Action,
  Handler,
  LoadMore,
  OperationCall,
  PageBind,
  PageCall,
  PageStateChange,
  PageStateValue,
  PageValue,
} from '#plugin-wire-action';

// Keys are local to their sibling collection; slot steps keep identically named children distinct.
export const PatchStep = z.union([
  z.string(),
  z.strictObject({ slot: z.string(), key: z.string() }),
]);

export type PatchStep = z.infer<typeof PatchStep>;

const address = z.array(PatchStep);

export const PatchOp = z.discriminatedUnion('op', [
  z.strictObject({
    op: z.literal('insert'),
    parent: address,
    slot: z.string().optional(),
    index: z.number().int().nonnegative(),
    node: WireNode,
  }),
  z.strictObject({ op: z.literal('remove'), key: address }),
  z.strictObject({
    op: z.literal('move'),
    key: address,
    parent: address,
    slot: z.string().optional(),
    index: z.number().int().nonnegative(),
  }),
  z.strictObject({
    op: z.literal('setProps'),
    key: address,
    props: z.record(z.string(), WireJson),
    unset: z.array(z.string()).optional(),
  }),
  z.strictObject({ op: z.literal('replace'), key: address, node: WireNode }),
]);

export type PatchOp = z.infer<typeof PatchOp>;

export {
  componentEventPayload,
  PluginEvent,
  componentEventRules,
  type ComponentEventRules,
} from '#plugin-wire-events';

export {
  componentEventHandler,
  propsWithin,
  WireProps,
} from '#plugin-kit-component-events';
