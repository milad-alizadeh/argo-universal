import type { ReactElement } from 'react';
import type { KitProps } from '../../kit-props';

export type MarkdownFence = {
  language?: string;
  /** The fence's text, without its markers. */
  code: string;
  /** The Agent is still writing this fence, so its text is only as far as it has got. */
  open: boolean;
  raw: string;
  fallback: ReactElement;
};

/** Whether a closed fence may share a row with the fences beside it. */
export type MarkdownFencePairing = (
  fence: Pick<MarkdownFence, 'language' | 'raw'>,
) => boolean;

export type MarkdownFenceRenderer = (
  fence: MarkdownFence,
) => ReactElement | null;

export type MarkdownProps = KitProps<'Markdown'> & {
  tone?: 'muted';
  /** Draw a fence inline or return null to keep its source. */
  renderFence?: MarkdownFenceRenderer;
  /** Fences of a language this accepts share a row when sent back to back, once the text is wide enough. */
  pairsFence?: MarkdownFencePairing;
  /** Lets a person select and copy the text on every platform; web already does. */
  selectable?: boolean;
  /** Clamp at a whole line or block within this many body lines. */
  numberOfLines?: number;
  onOverflowChange?: (overflowing: boolean) => void;
};
