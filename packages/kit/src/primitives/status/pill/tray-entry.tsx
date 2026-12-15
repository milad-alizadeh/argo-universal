import type * as React from 'react';
import { Pressable, View } from 'react-native';
import { cn } from '#kit/utils';
import { Chevron } from '#primitives/status/chevron';

/*
 * Where the Composer's tray puts an entry such as the Checkout's changes or the Session's work. `beside` rides
 * another tray row; `own` takes a row of its own, with a disclosure to the sheet it opens.
 *
 * An entry draws no surface: the tray is already one, and the Composer carries no Pill anywhere, so nothing there
 * stands on a second material (owner, 2026-12-15). Jump to latest, which floats over the Feed, is the exception.
 */
export type TrayEntryPlace = 'beside' | 'own';

type TrayEntryProps = Omit<
  React.ComponentProps<typeof Pressable>,
  'children'
> & {
  place: TrayEntryPlace;
  children: React.ReactNode;
};

// One touch target for an entry in the Composer's tray.
export function TrayEntry({
  place,
  children,
  ...props
}: TrayEntryProps): React.JSX.Element {
  return (
    <Pressable
      {...props}
      hitSlop={6}
      className={cn(placeClass[place], props.disabled && 'opacity-35')}
    >
      {children}
      {place === 'own' && <RowDisclosure />}
    </Pressable>
  );
}

const placeClass: Record<TrayEntryPlace, string> = {
  beside: 'shrink-0 flex-row items-center gap-1.5 active:opacity-70',
  own: 'w-full min-h-composer-tray-row flex-row flex-nowrap items-center gap-1.5 pl-4 pr-3 active:opacity-70',
};

// The row's own disclosure: the entry's sheet opens from here, as the Todos row's chevron opens its steps.
function RowDisclosure(): React.JSX.Element {
  return (
    <View className="ml-auto shrink-0">
      <Chevron direction="right" />
    </View>
  );
}
