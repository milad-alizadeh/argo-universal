import { Button } from '@repo/kit/primitives/actions/button';
import { IconSlot } from '@repo/kit/primitives/content/icon';
import { Text } from '@repo/kit/primitives/content/text';
import { cn } from '@repo/kit/utils';
import type { JSX } from 'react';
import { Platform, Text as NativeText, View } from 'react-native';
import {
  compactNumber,
  contextEstimate,
  contextFullness,
  contextPercent,
  contextUsedLabel,
  nearlyFullPercent,
  type ComposerContext,
} from '../../utils/status';
import { ContextGauge, ContextMeter } from './context-gauge';

export interface ContextSectionProps {
  context: ComposerContext;
  close: () => void;
  // False under a "Context" section header, where the card's own label would only repeat it.
  labelled?: boolean;
}

export function ContextSection({
  context,
  close,
  labelled = true,
}: ContextSectionProps): JSX.Element {
  const percent = contextPercent(context);
  const fullness = contextFullness(context);
  const nearlyFull = fullness > nearlyFullPercent;

  return (
    <View className="gap-3 py-2">
      <ContextSummary
        context={context}
        percent={percent}
        nearlyFull={nearlyFull}
        labelled={labelled}
      />
      <ContextMeter percent={fullness} />
      <ContextNote context={context} nearlyFull={nearlyFull} />
      <ContextActions context={context} close={close} />
    </View>
  );
}

function ContextSummary({
  context,
  percent,
  nearlyFull,
  labelled,
}: {
  context: ComposerContext;
  percent: number;
  nearlyFull: boolean;
  labelled: boolean;
}): JSX.Element {
  const counts = `${contextUsedLabel(context)} of ${compactNumber(context.size)} tokens`;
  const estimate = contextEstimate(context);

  return (
    <View
      className={cn(
        'flex-row flex-wrap items-center gap-x-2',
        labelled ? 'justify-between' : 'justify-start',
      )}
    >
      <View className="flex-row items-center gap-2">
        <IconSlot>
          <View className="h-full w-full">
            <ContextGauge percent={contextFullness(context)} />
          </View>
        </IconSlot>
        {labelled && <Text>Context</Text>}
      </View>
      <Text
        tone="muted"
        accessibilityLabel={
          estimate ? `${percent}% used. ${counts}. ${estimate}` : undefined
        }
      >
        <NativeText className={nearlyFull ? 'text-context-red' : undefined}>
          {percent}%
        </NativeText>
        {` · ${counts}`}
      </Text>
    </View>
  );
}

function ContextNote({
  context,
  nearlyFull,
}: {
  context: ComposerContext;
  nearlyFull: boolean;
}): JSX.Element | null {
  if (nearlyFull) {
    return (
      <NativeText numberOfLines={1} className="type-secondary text-context-red">
        Nearly full. Compact or Clear soon.
      </NativeText>
    );
  }

  if (!context.breakdown?.length) return null;

  const breakdown = context.breakdown
    .map(({ label, tokens }) => `${compactNumber(tokens)} ${label}`)
    .join(' · ');

  return (
    <Text role="secondary" tone="muted" numberOfLines={1}>
      {breakdown}
    </Text>
  );
}

// The actions stand apart from the meter above them, with the same gap between them as around them.
function ContextActions({ context, close }: ContextSectionProps): JSX.Element {
  return (
    <View className="flex-row gap-3 pt-1">
      <View className="min-w-0 flex-1">
        <Button
          fullWidth
          size={Platform.OS === 'ios' ? 'sm' : 'md'}
          variant="secondary"
          label="Compact"
          icon="compaction"
          disabled={!context.onCompact}
          onPress={action(context.onCompact, close)}
        />
      </View>
      <View className="min-w-0 flex-1">
        <Button
          fullWidth
          size={Platform.OS === 'ios' ? 'sm' : 'md'}
          variant="secondary"
          label="Clear"
          icon="clear"
          disabled={!context.onClear}
          onPress={action(context.onClear, close)}
        />
      </View>
    </View>
  );
}

function action(
  run: (() => void) | undefined,
  close: () => void,
): (() => void) | undefined {
  if (!run) return undefined;

  return () => {
    close();
    run();
  };
}
