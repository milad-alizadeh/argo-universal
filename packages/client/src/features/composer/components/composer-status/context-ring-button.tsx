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
import { ContextGauge } from './context-gauge';

export function ContextRingButton({
  context,
  disabled,
  onPress,
  children,
  ref,
}: {
  context?: ComposerContext;
  disabled: boolean;
  onPress: () => void;
  children?: ReactNode;
  ref?: ComponentProps<typeof Pressable>['ref'];
}): JSX.Element {
  const value = context
    ? { text: `${contextPercent(context)}% used` }
    : undefined;
  const glyph = (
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

  if (Platform.OS !== 'web') {
    return (
      <IconButton
        icon="agent"
        glyph={glyph}
        size="sm"
        variant="secondary"
        inset
        accessibilityLabel="Context window"
        accessibilityHint="Opens Agent and model"
        accessibilityValue={value}
        disabled={disabled}
        onPress={onPress}
      />
    );
  }

  return (
    <Pressable
      ref={ref}
      {...buttonInteractionProps({ disabled })}
      accessibilityLabel="Context window"
      accessibilityHint="Opens Agent and model"
      accessibilityValue={value}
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
