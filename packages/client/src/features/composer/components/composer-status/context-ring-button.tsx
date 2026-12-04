import { IconButton } from '@repo/kit/primitives/actions/icon-button';
import { buttonInteractionProps } from '@repo/kit/primitives/actions/pressable';
import { cn } from '@repo/kit/utils';
import type { ComponentProps, JSX, ReactNode } from 'react';
import { Platform, Pressable, View } from 'react-native';
import {
  contextFullness,
  contextPercent,
  type ComposerContext,
} from '../../utils/status';
import { composerFieldControlSize } from '../composer/composer-control-sizes';
import { ContextGauge } from './context-gauge';

interface ContextRingButtonProps {
  context?: ComposerContext;
  compact?: boolean;
  disabled: boolean;
  onPress: () => void;
  children?: ReactNode;
  ref?: ComponentProps<typeof Pressable>['ref'];
}

const compactRing = {
  ...composerFieldControlSize,
  material: 'plain',
} as const;

export function ContextRingButton({
  context,
  compact,
  disabled,
  onPress,
  children,
  ref,
}: ContextRingButtonProps): JSX.Element {
  const accessibility = {
    accessibilityLabel: compact ? 'Agent and model' : 'Context window',
    accessibilityHint: 'Opens Agent and model',
    accessibilityValue: context
      ? { text: `${contextPercent(context)}% used` }
      : undefined,
  };

  const glyph = (
    <ContextRingGlyph context={context}>{children}</ContextRingGlyph>
  );

  if (Platform.OS !== 'web' || compact) {
    return (
      <IconButton
        icon="agent"
        insetGlyph={glyph}
        insetCircle={compact ? compactRing : undefined}
        size="sm"
        variant="secondary"
        inset
        {...accessibility}
        disabled={disabled}
        onPress={onPress}
      />
    );
  }

  return (
    <Pressable
      ref={ref}
      {...buttonInteractionProps({ disabled })}
      {...accessibility}
      onPress={onPress}
      className={cn(
        'size-11 shrink-0 items-center justify-center rounded-full active:bg-pressed',
        disabled && 'opacity-35',
      )}
    >
      <View className="rounded-full bg-inset-control">{glyph}</View>
    </Pressable>
  );
}

function ContextRingGlyph({
  context,
  children,
}: Pick<ContextRingButtonProps, 'context' | 'children'>): JSX.Element {
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="size-8 items-center justify-center"
    >
      <View className="absolute inset-0">
        <ContextGauge percent={context ? contextFullness(context) : 0} />
      </View>
      {children}
    </View>
  );
}
