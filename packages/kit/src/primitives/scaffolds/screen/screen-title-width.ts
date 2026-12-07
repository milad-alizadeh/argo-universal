import type { ScreenHeader } from '#primitives/actions/action';
import type { PageOptions } from './screen-props';

/*
 * The bar items a native header draws after its title: Options, the direct Actions and the overflow, and on iOS Select
 * and the primary Action too, which Android draws as its FAB instead.
 */
export function trailingItemCount(
  platform: keyof typeof barItem,
  header: ScreenHeader,
  options: PageOptions | null,
): number {
  const barHoldsPrimary = platform === 'ios';

  return [
    options !== null,
    ...header.direct.map(() => true),
    header.overflow.length > 0,
    barHoldsPrimary && header.select !== null,
    barHoldsPrimary && header.primary !== undefined,
  ].filter(Boolean).length;
}

// A bar item's width and the bar's inset at each edge: UIKit's 44 pt items, Material's 48 dp icon buttons.
const barItem = { ios: 44, android: 48 } as const;

const barInset = 16;

// The narrowest a title gets, so a crowded bar still shows the start of its name.
const minimumTitleWidth = 96;

/*
 * How wide a phone header's title menu may grow before its name ends in an ellipsis, so a long name never pushes the
 * bar's items. iOS centres the title, so it keeps clear of the wider side on both; Android starts it after the leading
 * button and ends it before the trailing ones.
 */
export function toolbarTitleWidth(
  platform: keyof typeof barItem,
  window: number,
  trailing: number,
): number {
  const item = barItem[platform];

  const room =
    platform === 'ios'
      ? window - 2 * (barInset + item * Math.max(1, trailing))
      : window - 2 * barInset - item * (1 + trailing);

  return Math.max(minimumTitleWidth, room);
}
