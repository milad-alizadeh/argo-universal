import type { ComponentType, ReactNode } from 'react';

type PickerDrawing = ComponentType<{ id: string }>;

// The drawing the list-item folder hands in, once its index loads.
interface PickerRegistry {
  Drawing?: PickerDrawing;
}

const picker: PickerRegistry = {};

/*
 * The Move to… picker lists its places as ListItems, and ListItem draws it over a row it opens from. A native grouped
 * List's rows are FieldGroup rows, so it draws the picker itself; the list-item folder hands its drawing in, as
 * ListItem hands nestsChildren its rows, since this folder cannot import ListItem, which imports it. The picker
 * imports this file directly: through the folder's index, Android loads ListItem while the index is still loading,
 * and the hand-in reads undefined.
 */
export function drawsMovePicker(component: PickerDrawing): void {
  picker.Drawing = component;
}

// The Move to… picker for row `id` while it is open; nothing otherwise.
export function ListMovePicker({ id }: { id: string | undefined }): ReactNode {
  return picker.Drawing && id !== undefined ? <picker.Drawing id={id} /> : null;
}
