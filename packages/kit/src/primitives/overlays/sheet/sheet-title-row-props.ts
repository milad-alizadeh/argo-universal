import type { IconName } from '@repo/contracts/kit-symbols';
import type { SheetScreenAction } from './sheet-props';
import type { SheetScreenEntry } from './sheet-screens';

export type TitleRowProps = Pick<
  SheetScreenEntry,
  'title' | 'subtitle' | 'action' | 'closeLabel'
> & {
  // A pushed page's way back to the page below it.
  backLabel?: string;
  onBack: () => void;
  // The root page can dismiss the sheet.
  onClose?: () => void;
};

// The header's icon buttons have no danger tone, so a destructive action keeps its red label.
export const drawnAsIcon = (
  action: SheetScreenAction,
): action is SheetScreenAction & { icon: IconName } =>
  action.icon !== undefined && !action.destructive;
