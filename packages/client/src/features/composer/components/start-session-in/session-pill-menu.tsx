import { Menu, MenuTrigger } from '@repo/kit/primitives/overlays/menu';
import type { IconName } from '@repo/kit/symbols/icon-names';
import type * as React from 'react';

// One choice of a New Session pill. A Menu row has no supporting line (ADR-0042), so a Project's path is not drawn.
export interface SessionPillOption {
  value: string;
  label: string;
  icon?: IconName;
}

interface SessionPillMenuProps {
  // Names the choice, and labels the pill while nothing is chosen.
  title: string;
  leading: IconName;
  disabled?: boolean;
  value: string;
  options: readonly SessionPillOption[];
  onValueChange: (value: string) => void;
  // What the pill reads in place of the chosen option's label, as a picker pill's `summary` does (ADR-0042).
  summary?: string;
}

/*
 * A New Session pill's choices on a phone, opened in place from the pill: the stock SwiftUI Menu on iOS and the
 * Compose DropdownMenu on Android, both through the kit's `Menu` (ADR-0042, proposed amendment 2026-12-08).
 * A desktop window keeps the searchable picker, so this draws only where the content column is narrow.
 */
export function SessionPillMenu(
  props: SessionPillMenuProps,
): React.JSX.Element {
  const summary = props.summary ?? chosenLabel(props);

  /*
   * The menu names itself, as every Menu pill does: the web names the trigger from here, and the phones read the
   * chosen label out as the trigger's value, so a name on the trigger itself would be dropped.
   */
  return (
    <Menu
      accessibilityLabel={props.title}
      align="start"
      value={props.value}
      options={props.options}
      onValueChange={props.onValueChange}
      disabled={props.disabled}
      trigger={
        <MenuTrigger
          label={summary || props.title}
          icon={props.leading}
          bare
          disabled={props.disabled}
        />
      }
    />
  );
}

function chosenLabel(props: SessionPillMenuProps): string {
  const chosen = props.options.find((option) => option.value === props.value);

  return chosen?.label ?? '';
}
