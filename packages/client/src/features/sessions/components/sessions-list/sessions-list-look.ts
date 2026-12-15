import { type List, cardSides } from '@repo/kit/primitives/lists/list';
import type * as React from 'react';

type SessionsListLook = Pick<
  React.ComponentProps<typeof List>,
  'appearance' | 'onPhones' | 'padding' | 'rowsApart'
>;

// Web rows keep the same inset on both sides of the sidebar.
const padded = { web: { compact: 2, wide: 1 }, phone: cardSides } as const;

const inset = { web: 0, phone: 0 } as const;

/*
 * Web draws flat sidebar rows, set apart as tiles. Phones draw a grouped list per Project.
 * An inset list sits inside a list that already provides the side padding.
 */
export function sessionsListLook(
  placement: 'padded' | 'inset',
): SessionsListLook {
  const { web, phone } = placement === 'inset' ? inset : padded;

  return {
    appearance: 'plain',
    padding: web,
    rowsApart: true,
    onPhones: { appearance: 'grouped', padding: phone },
  };
}
