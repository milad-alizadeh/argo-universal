import { createContext, use, useMemo } from 'react';
import { Platform } from 'react-native';
import {
  type ListLook,
  type ListLookInput,
  resolveListLook,
} from './list-look';
import type { SectionDrawing } from './list-look-section';
import { useListPlace } from './list-place';
import { useWide } from './use-wide/use-wide';

export const ListLookContext = createContext<ListLook | null>(null);

type Declared = Pick<
  ListLookInput,
  'appearance' | 'density' | 'onPhones' | 'fit' | 'rowsApart'
>;

type Where = Pick<ListLookInput, 'place' | 'wide'>;

const lookOf = (declared: Declared, where: Where, inList: boolean): ListLook =>
  resolveListLook({ ...declared, ...where, inList, platform: Platform.OS });

function useWhere(): Where {
  const place = useListPlace();
  const wide = useWide();

  return useMemo(() => ({ place, wide }), [place, wide]);
}

/*
 * A List resolves its look once, from what it declares and where it sits, and provides it to everything it draws. The
 * phone overrides are read by their fields: a caller that builds them afresh on each draw would otherwise hand every
 * row a new look, and every row would draw again. A field added to `PhoneOverrides` is read here as well.
 */
export function useDeclaredListLook(declared: Declared): ListLook {
  const { appearance, density, fit, rowsApart } = declared;
  const phoneAppearance = declared.onPhones?.appearance;
  const phonePadding = declared.onPhones?.padding;
  const where = useWhere();

  return useMemo(() => {
    const onPhones =
      phoneAppearance === undefined
        ? undefined
        : { appearance: phoneAppearance, padding: phonePadding };

    return lookOf(
      { appearance, density, onPhones, fit, rowsApart },
      where,
      true,
    );
  }, [
    appearance,
    density,
    phoneAppearance,
    phonePadding,
    fit,
    rowsApart,
    where,
  ]);
}

const outsideLooks = new Map<string, ListLook>();

// Outside a List a part draws plain, in whichever place holds it.
function outsideLook({ place, wide }: Where): ListLook {
  const key = `${place}-${wide}`;
  const held = outsideLooks.get(key);

  if (held) return held;

  const look = lookOf(
    { appearance: 'plain', density: 'regular' },
    { place, wide },
    false,
  );

  outsideLooks.set(key, look);

  return look;
}

/*
 * The look of the List that holds this part, or a plain one where it sits in no List. A part whose place is not its
 * List's (a popover opened from a row) draws by its own place.
 */
export function useListLook(): ListLook {
  const provided = use(ListLookContext);
  const where = useWhere();

  return provided?.place === where.place ? provided : outsideLook(where);
}

export const useSectionDrawing = (): SectionDrawing => useListLook().section;

/*
 * Whether a row or section header in this List draws the desktop sidebar's drawing when it does not say: in the
 * sidebar, but not in a popover opened from it, which keeps its menu rows.
 */
export const drawsSidebar = (
  look: Pick<ListLook, 'sidebar' | 'menu'>,
): boolean => look.sidebar && !look.menu;

// How far a Screen heading over grouped cards moves in, so a narrow web heading starts on the cards' rows' text.
export function useCardHeadingInset(grouped: boolean): number {
  const where = useWhere();

  return grouped
    ? lookOf({ appearance: 'grouped', density: 'regular' }, where, false)
        .headingInset
    : 0;
}
