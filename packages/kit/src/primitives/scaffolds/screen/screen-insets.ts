type ScreenEdge = 'top' | 'bottom';

interface ScreenInsets {
  top: number;
  bottom: number;
  stack: boolean;
  // Undefined for an opaque header, zero while the floating one is measured.
  floatingHeader?: number;
  edges?: readonly ScreenEdge[];
  immersive?: boolean;
  footer?: boolean;
  automatic?: boolean;
}

const both: readonly ScreenEdge[] = ['top', 'bottom'];

/*
 * UIKit includes the status bar in its header height. A page-sized scroller
 * takes these insets itself, but a form beside a button cannot protect the button.
 */
interface ScreenPadding {
  paddingTop: number;
  paddingBottom: number;
}

export function screenInsets(page: ScreenInsets): ScreenPadding {
  const edges = page.edges ?? both;
  const skip = page.immersive || page.automatic;

  return {
    paddingTop: !skip && edges.includes('top') ? headerInset(page) : 0,
    paddingBottom:
      !skip && !page.footer && edges.includes('bottom') ? page.bottom : 0,
  };
}

function headerInset(page: ScreenInsets): number {
  if (!page.stack) return page.top;

  return page.floatingHeader === undefined
    ? 0
    : Math.max(page.top, page.floatingHeader);
}
