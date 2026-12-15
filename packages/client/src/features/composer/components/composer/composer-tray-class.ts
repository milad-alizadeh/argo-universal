import { glassMaterial } from '@repo/kit/primitives/content/liquid-glass';

/*
 * The trays above and below the Composer card on a wide window: the plan or request tray and the status tray.
 * On the web and desktop each tray is the card's own glass, the shared material the sidebar draws too: its fill,
 * edge and frost, so the Feed shows through the trays as it does through the card. A wide native window (iPad)
 * draws the flat tray Paper fills, content at 80% in light and a white 3% in dark, ringed.
 * Each tray tucks under the card, so it is inset by the card's corner radius: any less and its side and hairline
 * show in the card's rounded corner. The web card is `rounded-2xl` (18px), a native one `rounded-sheet` (28px).
 */
export const composerTrayFrameClass = 'self-stretch mx-7 web:mx-4.5 web:z-2';

/*
 * A phone's tray takes its side inset from the field's own radius (`phoneTrayInset`), as a style rather than a
 * class, so the inset follows the bar's height: its sides then meet the field's straight edges instead of landing
 * short of them, which is where the sliver in the field's top corner came from.
 */
export const composerPhoneTrayFrameClass = 'self-stretch';

export const composerTrayClass = `${composerTrayFrameClass} bg-tray shadow-tray ${glassMaterial.fill} ${glassMaterial.edge} ${glassMaterial.frost}`;

// A tray's row of pills: the status tray's on a wide window, the top tray's on a phone.
export const composerTrayRowClass =
  'h-composer-tray-row flex-row items-center pl-1.25 pr-1.5 gap-1';

/*
 * Each tray tucks 12px under the card, so its side and hairline never show in the card's rounded corner. The web's
 * card's fill is translucent, so on the web the tuck is clipped off at the card's edge: otherwise it
 * shows through the card as a band and a hairline. The clip stops 1px short of the card, so the card's own outer
 * ring draws the seam; flush, the tray covers it and only the card's white inner highlight shows there. The 64px
 * elsewhere keeps the tray's shadow, which reaches 44px.
 */
export const composerTopTrayTuckClass =
  '-mb-3 pb-3 web:[clip-path:inset(-64px_-64px_13px_-64px)]';

export const composerBottomTrayTuckClass =
  '-mt-3 pt-3 web:[clip-path:inset(13px_-64px_-64px_-64px)]';

// The line between a tray's sections: the tray ring's own width and colour, light and dark.
export const composerTrayDividerClass =
  'border-t border-shadow-subtle dark:border-hairline';
