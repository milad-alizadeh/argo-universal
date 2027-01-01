import { createContext } from 'react';

/*
 * Where a command pressed in an Agent's message is run. The Session screen supplies it, as it
 * supplies opening an image: the Feed knows a command was pressed, the screen knows the Terminal it
 * runs in. Without one, a command fence shows no Play, so a Feed drawn outside a Session runs
 * nothing.
 */
export const RunCommandContext = createContext<
  ((command: string) => void) | undefined
>(undefined);
