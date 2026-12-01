import { useIconSize } from '#primitives/content/icon';
import { useIconPixels } from '../../../symbols/icon-size';
import { isNativePhone } from '../../../use-size-class/use-size-class';
import type { OrbSize } from './orb-props';

const orbPixels: Record<OrbSize, number> = { sm: 20, md: 64 };

export function useOrbPixels(size: OrbSize): number {
  const iconPixels = useIconPixels(useIconSize());

  return size === 'sm' && isNativePhone() ? iconPixels : orbPixels[size];
}
