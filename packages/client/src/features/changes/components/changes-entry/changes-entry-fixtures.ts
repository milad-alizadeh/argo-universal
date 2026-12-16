import type { ChangesEntryProps } from './changes-entry';

// A Checkout with plenty changed, riding another tray row.
export const changedManyFiles = {
  summary: { files: 24, additions: 12_000, deletions: 400 },
  place: 'beside',
} satisfies Omit<ChangesEntryProps, 'onPress'>;

// The same Checkout where the tray has no Todos, so the entry takes the row and shows its disclosure.
export const changedManyFilesOwnRow = {
  ...changedManyFiles,
  place: 'own',
} satisfies Omit<ChangesEntryProps, 'onPress'>;
