import { Icon, SecondaryGlyphs } from '@repo/kit/primitives/content/icon';
import { Sheet } from '@repo/kit/primitives/overlays/sheet';
import { useCallback, useRef, type ComponentRef, type RefObject } from 'react';
import type * as React from 'react';
import { Platform, View, type Pressable } from 'react-native';
import { useAfterClose } from '../../hooks/use-after-close';
import { useComposerOverlay } from '../../hooks/use-composer-overlay';
import type { ComposerContext } from '../../utils/status';
import { ContextRingButton } from '../composer-status/context-ring-button';
import { AgentIcon } from './agent-icon';
import { AgentModelMenu } from './agent-model-menu';
import type { ComposerConfigurationProps } from './configuration-types';

type SheetProps = {
  configuration: ComposerConfigurationProps;
  disabled: boolean;
  context?: ComposerContext;
  showRing?: boolean;
  iconOnly?: boolean;
  trigger: React.ComponentProps<typeof Sheet>['trigger'];
};

/*
 * Configure as a sheet whose Model and option rows push their choices as pages. Add Agents leaves for another page, so
 * it waits for the sheet to report closed: a route opened while SwiftUI's sheet is still presented mounts under it
 * and is never shown (#1738).
 */
export function AgentModelSheet(props: SheetProps): React.JSX.Element {
  const [open, setOpen] = useComposerOverlay(props.disabled);
  const after = useAfterClose(setOpen);
  const { ref, openRing, closed } = useRingOpener(after);

  return (
    <View className="min-w-0 shrink flex-row items-center web:gap-2">
      {props.showRing && (
        <ContextRingButton
          context={props.context}
          compact={props.iconOnly}
          disabled={props.disabled}
          ref={ref}
          onPress={openRing}
        >
          <RingAgentGlyph {...props} />
        </ContextRingButton>
      )}
      <Sheet
        open={open}
        onOpenChange={after.onOpenChange}
        onClosed={closed}
        keepPageHeight={Platform.OS === 'android'}
        {...sheetProps(props)}
      >
        <Sheet.Screen name="configure" title="Agent and model">
          <AgentModelPage
            configuration={props.configuration}
            context={props.context}
            close={after.close}
          />
        </Sheet.Screen>
      </Sheet>
    </View>
  );
}

function RingAgentGlyph({
  configuration,
  iconOnly,
}: SheetProps): React.JSX.Element | null {
  if (!configuration.agent)
    return iconOnly ? <Icon name="agent" size="sm" /> : null;

  const logo = <AgentIcon agent={configuration.agent} size="sm" />;

  return iconOnly ? <SecondaryGlyphs>{logo}</SecondaryGlyphs> : logo;
}

type RingOpener = {
  ref: RefObject<ComponentRef<typeof Pressable> | null>;
  openRing: () => void;
  closed: () => void;
};

// The web Sheet restores focus to its registered trigger. After a ring launch, return it to the ring itself.
function useRingOpener({
  onOpenChange,
  closed: sheetClosed,
}: ReturnType<typeof useAfterClose>): RingOpener {
  const ref = useRef<ComponentRef<typeof Pressable>>(null);
  const openedFromRing = useRef(false);

  const openRing = useCallback((): void => {
    openedFromRing.current = true;
    onOpenChange(true);
  }, [onOpenChange]);

  const closed = useCallback((): void => {
    sheetClosed();

    if (!openedFromRing.current) return;

    openedFromRing.current = false;

    if (Platform.OS === 'web')
      requestAnimationFrame(() => ref.current?.focus());
  }, [sheetClosed]);

  return { ref, openRing, closed };
}

// Add Agents closes the sheet and then runs, as a Composer popover's actions do.
function addingAfterClose(
  configuration: ComposerConfigurationProps,
  close: (after?: () => void) => void,
): ComposerConfigurationProps {
  const { agentChoices } = configuration;

  if (!agentChoices) return configuration;

  return {
    ...configuration,
    agentChoices: { ...agentChoices, onAdd: () => close(agentChoices.onAdd) },
  };
}

// Configure's rows as a page of a sheet, whose Model and option rows push their choices on that sheet's stack.
export function AgentModelPage({
  configuration,
  context,
  close,
}: {
  configuration: ComposerConfigurationProps;
  context: ComposerContext | undefined;
  close: (after?: () => void) => void;
}): React.JSX.Element {
  return (
    <AgentModelMenu
      configuration={addingAfterClose(configuration, close)}
      wide={false}
      context={context}
      close={() => close()}
    />
  );
}

const sheetProps = (
  props: SheetProps,
): Pick<
  React.ComponentProps<typeof Sheet>,
  'label' | 'trigger' | 'contentScrolls'
> => ({
  label: 'Agent and model',
  trigger: props.trigger,
  contentScrolls: true,
});
