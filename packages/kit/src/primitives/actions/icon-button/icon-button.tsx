import type { ComponentProps, ReactElement } from 'react';
import type { Pressable } from 'react-native';
import type { IconSymbol } from '../../../symbols/icon-symbol';
import type { KitProps } from '../../kit-props';
import { InsetIconButton } from './icon-button-inset';
import { WebIconButton } from './icon-button-web';

// What a Plugin sends for an IconButton over the wire.
export type IconButtonDataProps = KitProps<'IconButton'>;

/*
 * `muted` is for the app's own screens, not the wire: a ghost glyph in the secondary tone, as an Icon's muted tone.
 * The rest of a Pressable's props pass through on the web, since a Radix trigger clones its child with handlers and aria state.
 */
export type IconButtonProps = IconButtonDataProps & {
  testID?: string;
  muted?: boolean;
  // A glyph in the theme's danger red, as a control that is on and warns, such as a muted microphone.
  danger?: boolean;
  // On the web, a 28 box on a line of 28 controls, such as the Composer's beside its Pills.
  control?: boolean;
  // On the web, a see-through frosted circle with no outline, so the button sits in the glass around it.
  glass?: boolean;
  // A second glyph in the same button. The action and spoken label always describe the current state.
  alternateIcon?: { name: IconSymbol; visible: boolean };
  // iOS Composer: a 32-point control in a 48-point touch target.
  inset?: boolean;
  // A custom drawing inside the native inset circle, such as an Agent logo with a Context gauge.
  insetGlyph?: ReactElement;
  glassTint?: 'dark';
  // The glyph breathes while what the button acts on is still starting, as a call connecting.
  pending?: boolean;
  // A fixed circle for a tightly spaced group, with an independent hit size when it sits inside a field.
  insetCircle?: {
    diameter: number;
    hitSize?: number;
    material:
      | 'clear'
      | 'dark-glass'
      | 'tonal'
      | 'solid'
      | 'solid-danger'
      // A see-through circle with a hairline ring, so the glass it sits on shows through.
      | 'outline'
      | 'plain';
  };
} & Omit<
    ComponentProps<typeof Pressable>,
    keyof IconButtonDataProps | 'children' | 'style' | 'className' | 'ref'
  >;

export type { IconButtonSize } from '@repo/contracts/kit-tokens';

// The plain file is the web and Electron drawing; iOS and Android live in the `.ios` and `.android` files (ADR-0020).
export function IconButton(props: IconButtonProps): ReactElement {
  return props.insetCircle ? (
    <InsetIconButton {...props} />
  ) : (
    <WebIconButton {...props} />
  );
}
