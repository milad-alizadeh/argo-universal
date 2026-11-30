import { createContext } from 'react';
import type {
  MarkdownFencePairing as FencePairing,
  MarkdownFenceRenderer,
} from './markdown-props';

export const MarkdownTone = createContext<'muted' | undefined>(undefined);

export const MarkdownSelectable = createContext(false);

export const MarkdownFenceRendering = createContext<
  MarkdownFenceRenderer | undefined
>(undefined);

export const MarkdownFencePairing = createContext<FencePairing | undefined>(
  undefined,
);
