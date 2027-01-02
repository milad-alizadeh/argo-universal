import { createContext, useContext } from 'react';
import { Platform } from 'react-native';
import type { TextProps } from '#primitives/content/text';
import type {
  MarkdownFencePairing as FencePairing,
  MarkdownFenceRenderer,
  MarkdownProps,
} from './markdown-props';

export const MarkdownTone = createContext<'muted' | undefined>(undefined);

export const MarkdownSelectable =
  createContext<NonNullable<MarkdownProps['selectable']>>(false);

type SelectionProps = Pick<TextProps, 'selectable' | 'style'>;

const rangeSelection = { userSelect: 'text' } as const;

export function useMarkdownSelection({
  selectable,
  style,
}: SelectionProps = {}): SelectionProps {
  const mode = useContext(MarkdownSelectable);
  const enabled = selectable ?? Boolean(mode);

  if (Platform.OS === 'ios' && enabled && mode === 'text') {
    return {
      selectable: enabled,
      style: style ? [style, rangeSelection] : rangeSelection,
    };
  }

  return { selectable: enabled, style };
}

export const MarkdownFenceRendering = createContext<
  MarkdownFenceRenderer | undefined
>(undefined);

export const MarkdownFencePairing = createContext<FencePairing | undefined>(
  undefined,
);
