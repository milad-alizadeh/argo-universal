import type * as React from 'react';
import { useContext } from 'react';
import type { IconSizeValue } from '../../../symbols/icon-size';
import { isNativePhone } from '../../../use-size-class/use-size-class';
import { IconSizeContext } from './icon-size-context';

export interface IconSizeProviderProps {
  size?: IconSizeValue;
  phoneSize?: IconSizeValue;
  children: React.ReactNode;
}

// A control's default icon size; an icon that names its own size keeps it, and a fixed size outside it still wins.
export function IconSizeProvider(
  props: IconSizeProviderProps,
): React.JSX.Element {
  const outside = useContext(IconSizeContext);

  const size =
    props.phoneSize !== undefined && isNativePhone()
      ? props.phoneSize
      : props.size;

  const sizing =
    size === undefined || outside?.fixed ? outside : { size, fixed: false };

  return <IconSizeContext value={sizing}>{props.children}</IconSizeContext>;
}
