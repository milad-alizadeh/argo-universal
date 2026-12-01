import { buttonInteractionProps } from '@repo/kit/primitives/actions/pressable';
import { cn } from '@repo/kit/utils';
import type { ComponentProps, JSX, ReactNode } from 'react';
import { Pressable, View } from 'react-native';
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
  return (
    <Pressable
      ref={ref}
      {...buttonInteractionProps({ disabled })}
      accessibilityLabel="Context window"
      accessibilityHint="Opens Agent and model"
      accessibilityValue={
        context ? { text: `${contextPercent(context)}% used` } : undefined
      }
      onPress={onPress}
      className={cn(
        'size-11 shrink-0 items-center justify-center rounded-full active:bg-pressed',
        disabled && 'opacity-35',
      )}
    >
      <View
        pointerEvents="none"
        className="size-8 items-center justify-center rounded-full bg-inset-control"
      >
        <View className="absolute inset-0">
          <ContextGauge percent={context ? contextFullness(context) : 0} />
        </View>
        {children}
      </View>
    </Pressable>
  );
}
