import { RowPositionContext } from '@repo/kit/list-context';
import { cn } from '@repo/kit/utils';
import { use } from 'react';
import { FadeIn } from 'react-native-reanimated';

const fadeInMilliseconds = 200;

const fades = { entering: FadeIn.duration(fadeInMilliseconds) };

const noFades = {};

// Rows that mount while the list reorders fade in; otherwise they appear at once. Leaving rows fade through `closing`.
export function rowFade(animate?: boolean): Partial<typeof fades> {
  return animate ? fades : noFades;
}

/*
 * A flat web row's hover and selected tints take the menu-row radius; the List sets its rows apart (`rowsApart`), and a
 * Project's last row sits 20 above the next Project's heading. The row does not clip, so a tree's rail runs on across
 * the gap to the next row.
 */
const sectionEnd = 'web:mb-4.5 web:wide:mb-sidebar-section-gap';

const flatRow = 'web:rounded-xl';

function rowClassName(closing?: boolean, endsSection?: boolean): string {
  return cn(
    'web:transition-opacity web:duration-150',
    flatRow,
    endsSection && sectionEnd,
    closing && 'opacity-0',
  );
}

// A row's place in its Project's section decides the space below it.
export function useRowClassName(closing?: boolean): string {
  const { position } = use(RowPositionContext);

  return rowClassName(closing, position === 'last' || position === 'only');
}

// Wide sections use the sidebar's 8px heading gap and 16px section gap.
export function headingClassName(collapsed: boolean): string {
  return cn(
    'web:pt-0.5 web:wide:pt-0',
    collapsed ? sectionEnd : 'web:mb-1 web:wide:mb-sidebar-heading-gap',
  );
}

// The empty Project's line ends its section as a last row does.
export const emptyRowClassName = sectionEnd;
