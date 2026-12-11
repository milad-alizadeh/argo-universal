import type { ReactElement } from 'react';
import type { TriggerElement } from '#primitives/overlays/open-state';

/*
 * A touch platform has no hover, so an icon-only header button draws alone. Its own file keeps the phone bundle off
 * the Tooltip, whose phone Popover is a Sheet that draws ListItems, which import these actions back.
 */
export function HeaderButtonTooltip(props: {
  label: string;
  children: NonNullable<TriggerElement>;
}): ReactElement {
  return props.children;
}
