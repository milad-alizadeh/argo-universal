import { z } from 'zod';
import { LinkMarkContext, LinkMarkItem } from '#plugin-link-mark-item';
import {
  ProjectDetailsItem,
  projectDetailsRowLimit,
} from '#plugin-project-details-item';
import { SessionBarItem } from '#plugin-session-bar-item';
import { SessionRowItem } from '#plugin-session-row-item';
import { Change, sessionChangesSlot } from '#session-change';

// A Slot id is versioned, so a later context shape gets a new id instead of breaking Plugins (Grafana's extension points).
export const projectDetailsSlotId = 'argo/project/details/v1';

export const sessionRowSlotId = 'argo/session/row/v1';

export const sessionBarSlotId = 'argo/session/bar/v1';

export const sessionChangesSlotId = 'argo/session/changes/v1';

export const linkMarkSlotId = 'argo/link/mark/v1';

export const sessionComparisonSlotId = 'argo/session/comparison/v1';

export const toolCallSlotId = 'argo/feed/tool-call/v1';

export const messageSlotId = 'argo/feed/message/v1';

/*
 * How many items a Slot shows before "+N": on a phone (iOS, Android) and on a desktop (macOS, web).
 * `perPlugin` caps what one Plugin may send for one context, shown or not; null keeps every item.
 */
type ItemCap = number | null;

export type SlotLimit = { phone: number; desktop: number; perPlugin: ItemCap };

/*
 * Items of a fixed shape, asked for once per list in one batched call keyed by `key` (ADR-0035). Argo
 * draws them after its own, in declared Plugin order, up to `limit`.
 */
export type ItemsContent<Key extends string, Item extends z.ZodObject> = {
  type: 'items';
  key: Key;
  item: Item;
  limit: SlotLimit;
  /*
   * How often, in milliseconds, Argo asks the Plugins again while a list is open: the Plugin's Queries are made due and
   * its provider asked. The clock is Argo's and lasts as long as an App has the list open (ADR-0052); a Plugin runs none.
   */
  refreshMs?: number;
};

// The cap on how many contexts one batched call names: a list longer than this asks again.
export const slotItemsListLimit = 500;

type Strict<Fields extends { readonly [field: string]: z.core.$ZodType }> =
  z.ZodObject<Fields, z.core.$strict>;

export type AttributedItem<Item extends z.ZodObject> = Strict<{
  pluginId: z.ZodString;
  item: Item;
}>;

// What one context of an items Slot shows, and the rest behind "+N", each with its Plugin.
export type MergedItems<Item extends z.ZodObject> = Strict<{
  items: z.ZodArray<AttributedItem<Item>>;
  overflow: z.ZodArray<AttributedItem<Item>>;
}>;

export type ItemsSlot<
  Id extends string,
  Context extends z.ZodObject,
  Key extends string,
  Item extends z.ZodObject,
> = {
  id: Id;
  kind: 'add-only';
  content: ItemsContent<Key, Item>;
  context: Context;
  input: Strict<{ slotId: z.ZodLiteral<Id>; contexts: z.ZodArray<Context> }>;
  merged: MergedItems<Item>;
};

export type ReplaceableSlot<Id extends string> = {
  id: Id;
  kind: 'replaceable';
};

type ItemsSlotEntry = <
  Id extends string,
  Context extends z.ZodObject,
  Key extends keyof Context['shape'] & string,
  Item extends z.ZodObject,
>(
  id: Id,
  context: Context,
  content: Omit<ItemsContent<Key, Item>, 'type'>,
) => ItemsSlot<Id, Context, Key, Item>;

export const itemsSlotEntry: ItemsSlotEntry = (id, context, content) => ({
  id,
  kind: 'add-only',
  content: { type: 'items', ...content },
  context,
  input: itemsInput(id, context),
  merged: mergedItems(content.item),
});

// One batched call names at least one context, and at most `slotItemsListLimit`.
const itemsInput = <Id extends string, Context extends z.ZodObject>(
  id: Id,
  context: Context,
): ItemsSlot<Id, Context, string, z.ZodObject>['input'] =>
  z.strictObject({
    slotId: z.literal(id),
    contexts: z.array(context).min(1).max(slotItemsListLimit),
  });

// One context's answer from an items Slot, as the App reads it back.
export function mergedItems<Item extends z.ZodObject>(
  item: Item,
): MergedItems<Item> {
  const attributed = z.strictObject({ pluginId: z.string(), item });

  return z.strictObject({
    items: z.array(attributed),
    overflow: z.array(attributed),
  });
}

const replaceable = <Id extends string>(id: Id): ReplaceableSlot<Id> => ({
  id,
  kind: 'replaceable',
});

// A Session row's context: ids only (ADR-0030); a Plugin reads a Session's branch through `argo.sessions.get`.
const SessionRowContext = z.strictObject({
  sessionId: z.string().min(1),
  projectId: z.string().min(1),
});

// Git allows longer branch names, but none a forge offers as a base.
const branchNameLimit = 255;

/*
 * The branch a Session's work merges into, such as the base of the pull request its branch belongs to (ADR-0052). Argo
 * compares the Session's Changes against it in place of the Project's main branch, and draws nothing of it.
 */
export const SessionComparisonItem = z.strictObject({
  branch: z.string().trim().min(1).max(branchNameLimit),
});

export type SessionComparisonItem = z.infer<typeof SessionComparisonItem>;

// A Project details context: the Project's id, which is also the key one batched call answers by.
const ProjectDetailsContext = z.strictObject({
  projectId: z.string().min(1),
});

// Every Slot is one entry: adding an entry is the whole job of adding a Slot.
export const addOnlySlots = [
  // Every row is the Plugin's own data and Argo draws it; the choice behind a row is a Plugin page (ADR-0046).
  itemsSlotEntry(projectDetailsSlotId, ProjectDetailsContext, {
    key: 'projectId',
    item: ProjectDetailsItem,
    limit: {
      phone: projectDetailsRowLimit,
      desktop: projectDetailsRowLimit,
      perPlugin: projectDetailsRowLimit,
    },
  }),
  itemsSlotEntry(sessionRowSlotId, SessionRowContext, {
    key: 'sessionId',
    item: SessionRowItem,
    limit: { phone: 1, desktop: 3, perPlugin: 8 },
    refreshMs: sessionChangesSlot.refreshMs,
  }),
  // One Workbench card holds each Plugin's lines; nothing is drawn under the header (ADR-0035).
  itemsSlotEntry(sessionBarSlotId, SessionRowContext, {
    key: 'sessionId',
    item: SessionBarItem,
    limit: { phone: 1, desktop: 1, perPlugin: null },
    refreshMs: sessionChangesSlot.refreshMs,
  }),
  // A Session's Changes, such as the PRs a Plugin attached (ADR-0052); Argo's Changes card and Inspector draw them.
  itemsSlotEntry(sessionChangesSlotId, SessionRowContext, {
    key: 'sessionId',
    item: Change,
    ...sessionChangesSlot,
  }),
  // The first Plugin's branch stands; Argo asks it when it reads a Session's Changes and keeps none of it (ADR-0052).
  itemsSlotEntry(sessionComparisonSlotId, SessionRowContext, {
    key: 'sessionId',
    item: SessionComparisonItem,
    limit: { phone: 1, desktop: 1, perPlugin: 1 },
  }),
  // The state beside a link to a pull request or an Issue, from the record its Plugin keeps (ADR-0052); one Plugin answers a link.
  itemsSlotEntry(linkMarkSlotId, LinkMarkContext, {
    key: 'href',
    item: LinkMarkItem,
    limit: { phone: 1, desktop: 1, perPlugin: 1 },
    refreshMs: sessionChangesSlot.refreshMs,
  }),
] as const;

// Replaceable Slots carry props, not a context; Plugins reach them through `ui.render` (ADR-0027).
export const replaceableSlots = [
  replaceable(toolCallSlotId),
  replaceable(messageSlotId),
] as const;
