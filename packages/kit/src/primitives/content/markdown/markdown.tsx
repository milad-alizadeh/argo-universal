import type * as React from 'react';
import { memo, useMemo, useState } from 'react';
import { View } from 'react-native';
import { lexMarkdown } from '#kit/lex-markdown';
import { keepBlockPrefix } from './block-keys';
import { Blocks } from './block-tokens';
import { ArrivalsContext, useArrivals } from './markdown-arrivals';
import { MarkdownClamp } from './markdown-clamp';
import type { MarkdownProps } from './markdown-props';
import {
  MarkdownFencePairing,
  MarkdownFenceRendering,
  MarkdownSelectable,
  MarkdownTone,
} from './markdown-tone';
import { lexStreamingMarkdown } from './streaming-text';
import { usePacedText } from './use-paced-text';

// Foundations / Markdown: one prose drawing wherever the kit is used.
export const Markdown = memo(function Markdown({
  tone,
  selectable = false,
  renderFence,
  pairsFence,
  ...rest
}: MarkdownProps) {
  return (
    <MarkdownTone value={tone}>
      <MarkdownSelectable value={selectable}>
        <MarkdownFenceRendering value={renderFence}>
          <MarkdownFencePairing value={pairsFence}>
            <ClampedContent {...rest} />
          </MarkdownFencePairing>
        </MarkdownFenceRendering>
      </MarkdownSelectable>
    </MarkdownTone>
  );
});

function ClampedContent({
  numberOfLines,
  onOverflowChange,
  ...content
}: MarkdownProps): React.JSX.Element {
  return (
    <MarkdownClamp lines={numberOfLines} onOverflowChange={onOverflowChange}>
      <MarkdownContent {...content} />
    </MarkdownClamp>
  );
}

function useTokens(
  text: string,
  streaming: boolean,
): ReturnType<typeof keepBlockPrefix> {
  const tokens = useMemo(
    () => (streaming ? lexStreamingMarkdown(text) : lexMarkdown(text)),
    [text, streaming],
  );

  const [drawing, setDrawing] = useState(() => ({ tokens, blocks: tokens }));

  if (tokens === drawing.tokens) return drawing.blocks;

  const blocks = keepBlockPrefix(drawing.blocks, tokens);

  setDrawing({ tokens, blocks });

  return blocks;
}

function MarkdownContent({
  text,
  streaming = false,
}: MarkdownProps): React.JSX.Element {
  const shown = usePacedText(text, streaming);
  // Text still being released is drawn as streamed text, so a held marker or open emphasis never shows bare.
  const writing = streaming || shown !== text;
  const tokens = useTokens(shown, writing);
  const arrivals = useArrivals(writing);

  return (
    <View className="max-w-full web:select-text gap-paragraph wide-type:gap-paragraph-wide">
      <ArrivalsContext value={arrivals}>
        <Blocks tokens={tokens} streaming={writing} />
      </ArrivalsContext>
    </View>
  );
}
