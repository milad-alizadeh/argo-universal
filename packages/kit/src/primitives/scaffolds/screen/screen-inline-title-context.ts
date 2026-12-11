import { createContext } from 'react';

/*
 * Kit-only, as `ScreenMenuContext`. True while the page heads its content with a bar of its own under the title, such
 * as a row of tabs: the title stays inline, so the header keeps one height and never grows or shrinks over that bar.
 */
export const ScreenInlineTitleContext = createContext(false);
