import type { SFSymbol } from 'expo-symbols';

/*
 * iOS draws its chevron at this share of the icon beside it, so its ink stands as tall as Material's chevron does in
 * the same box (about 14 of 24): an SF chevron fills most of its box where Material's fills about half.
 */
export const iosChevronScale = 0.7;

/*
 * On iOS and Android a chevron sits in a square about two thirds of the icon beside it, which holds its ink turned
 * either way. In the icon's own box the chevron's ink left a third of the box empty on each side, which widened the gap
 * before it.
 */
export const nativeChevronBoxShare = 0.67;

// SF's chevrons read large beside its other symbols, so the desktop draws one at three quarters of its set size.
export const desktopChevronScale = 0.75;

export const chevronSymbols = new Set<SFSymbol>([
  'chevron.up',
  'chevron.down',
  'chevron.left',
  'chevron.right',
  'chevron.forward',
  'chevron.up.chevron.down',
]);
