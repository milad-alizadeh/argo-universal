import { createContext } from 'react';

/*
 * Told as a Markdown starts and stops drawing text that is still being written: while it streams, and after that
 * for as long as its reveal is still releasing what streamed (use-paced-text.ts).
 */
export const MarkdownWriting = createContext<
  ((writing: boolean) => void) | undefined
>(undefined);
