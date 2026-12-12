import { menuInsetClassName } from '@repo/kit/menu-surface';
import { buttonInteractionProps } from '@repo/kit/primitives/actions/pressable';
import { Icon } from '@repo/kit/primitives/content/icon';
import { glassMaterialClass } from '@repo/kit/primitives/content/liquid-glass';
import { Text } from '@repo/kit/primitives/content/text';
import {
  MenuTrigger,
  type MenuTriggerProps,
} from '@repo/kit/primitives/overlays/menu';
import { SizeClass } from '@repo/kit/size-class/size-class';
import { cn } from '@repo/kit/utils';
import type * as React from 'react';
import { Platform, Pressable, View } from 'react-native';
import { useContentWide } from '#lib/product/content-layout';
import type { ComposerContext } from '../../utils/status';
import { ComposerPopover } from '../composer-popover/composer-popover';
import { AgentIcon } from './agent-icon';
import { AgentModelMenu } from './agent-model-menu';
import { AgentModelSheet } from './agent-model-sheet';
import { AgentModelTrailing, agentModelEffort } from './agent-model-trailing';
import { useCommitEffortFallback } from './configuration-effects';
import type { ComposerConfigurationProps } from './configuration-types';
import {
  agentName,
  selectedChoice,
  selection,
  modelName,
} from './configuration-values';
import { useOptimisticConfig } from './use-optimistic-config';

interface ControlProps {
  configuration: ComposerConfigurationProps;
  disabled: boolean;
  context?: ComposerContext;
  iconOnly?: boolean;
}

interface TriggerProps extends ControlProps {
  wide: boolean;
}

const agentModelMenuWidth = 320;

export function ComposerAgentModelControl(
  props: ControlProps,
): React.JSX.Element | null {
  const wide = useContentWide();
  const configuration = useOptimisticConfig(props.configuration);

  useCommitEffortFallback(props.configuration);

  if (!props.context && nothingToConfigure(configuration)) return null;

  return (
    <AgentModelOverlay {...props} configuration={configuration} wide={wide} />
  );
}

// Hidden until an Agent is chosen, and while neither a model nor an installed Agent can show.
export function nothingToConfigure(
  configuration: ComposerConfigurationProps,
): boolean {
  if (configuration.agent) return false;

  if (configuration.agentChoices) return false;

  return !hasModel(configuration);
}

// Desktop opens the menu as a popover; everything else opens the Sheet.
function AgentModelOverlay(props: TriggerProps): React.JSX.Element {
  if (props.iconOnly || Platform.OS !== 'web' || !props.wide)
    return (
      <AgentModelSheet
        {...props}
        trigger={props.iconOnly ? undefined : agentModelTrigger(props)}
        showRing={props.iconOnly || (!props.wide && showsRing(props))}
      />
    );

  return (
    <SizeClass
      compact={
        <AgentModelSheet
          {...props}
          trigger={agentModelTrigger(props)}
          showRing={false}
        />
      }
      wide={<AgentModelPopover {...props} />}
    />
  );
}

function showsRing({ configuration, context }: TriggerProps): boolean {
  return !!context || (!!configuration.agentChoices && !!configuration.agent);
}

const agentModelPopoverLayout = {
  width: agentModelMenuWidth,
  className: 'shrink min-w-0',
};

// A desktop window keeps Configure in a popover, its Agent and Model choices in popovers beside it.
function AgentModelPopover(props: TriggerProps): React.JSX.Element {
  return (
    <ComposerPopover
      listContent
      label="Agent and model"
      contentClassName={cn(
        'composer-popover overflow-hidden dark:border-0',
        menuInsetClassName,
        glassMaterialClass,
      )}
      {...agentModelPopoverLayout}
      trigger={agentModelTrigger(props)}
    >
      {() => <AgentModelMenu configuration={props.configuration} wide />}
    </ComposerPopover>
  );
}

// The phone keeps the model's name beside the Agent's ring button.
function agentModelTrigger(props: TriggerProps): React.JSX.Element {
  if (props.wide) return <MenuTrigger {...agentModelTriggerProps(props)} />;

  return (
    <ModelNameButton
      configuration={props.configuration}
      label={triggerLabel(props)}
      disabled={props.disabled}
    />
  );
}

type ModelNameButtonProps = React.ComponentProps<typeof Pressable> & {
  configuration: ComposerConfigurationProps;
  label: string;
};

function ModelNameButton({
  configuration,
  label,
  disabled,
  ...props
}: ModelNameButtonProps): React.JSX.Element {
  return (
    <Pressable
      {...props}
      {...buttonInteractionProps({ disabled })}
      accessibilityLabel="Agent and model"
      accessibilityValue={{ text: label }}
      className={cn(
        'min-h-11 min-w-0 shrink flex-row items-center gap-0.5 rounded-md pr-1 web:pl-1 web:hover:bg-hover active:bg-pressed',
        disabled && 'opacity-35',
      )}
    >
      <View className="min-w-0 shrink">
        <Text
          role="control"
          tone={Platform.OS === 'web' ? 'muted' : 'neutral'}
          numberOfLines={1}
        >
          {label}
        </Text>
      </View>
      {Platform.OS === 'web' && (
        <Icon name="chevron-up-down" size="sm" tone="muted" />
      )}
      <AgentModelTrailing configuration={configuration} wide={false} />
    </Pressable>
  );
}

function agentModelTriggerProps(props: TriggerProps): MenuTriggerProps {
  const { configuration, wide } = props;

  return {
    label: triggerLabel(props),
    accessibilityLabel: 'Agent and model',
    detail: agentModelEffort(props),
    disabled: props.disabled,
    leading: agentModelLeading(props),
    trailing: <AgentModelTrailing configuration={configuration} wide={wide} />,
  };
}

// Keep the Agent identity stable while its settings load inside the picker; it is a control icon, as the other triggers'.
function agentModelLeading(props: TriggerProps): React.JSX.Element | undefined {
  if (!props.wide) return undefined;

  if (props.configuration.agent)
    return <AgentIcon agent={props.configuration.agent} size="sm" />;

  return <Icon name="agent" />;
}

// Unlike Configure's Agent row, the trigger shows no id for an Agent that is not installed.
function triggerLabel({ configuration }: TriggerProps): string {
  return agentModelLabel(configuration);
}

// The model's name, else the Agent's, as a trigger or a row's value names the Agent and its model.
export function agentModelLabel(
  configuration: ComposerConfigurationProps,
): string {
  return (
    modelName(selectedChoice(configuration, 'model')) ||
    agentName(configuration.agent) ||
    'Choose Agent'
  );
}

function hasModel(configuration: ComposerConfigurationProps): boolean {
  return !!configuration.agentId && !!selection(configuration, 'model');
}
