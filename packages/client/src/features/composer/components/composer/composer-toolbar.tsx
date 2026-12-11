import { IconButton } from '@repo/kit/primitives/actions/icon-button';
import { cn } from '@repo/kit/utils';
import type * as React from 'react';
import { useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { ConversationStartWave } from '../../../../lib/product/frame-backdrop';
import {
  ComposerAgentModelControl,
  ComposerModeControl,
} from '../composer-configuration/composer-configuration';
import { ComposerStatusControls } from '../composer-status/composer-status';
import { useCallGlyphFade } from './composer-conversation-glyph-motion';
import { ComposerCallPointer } from './composer-conversation-pointer';
import { edgeOf } from './composer-edge';
import { ComposerMuteButtons } from './composer-mute-buttons';
import { sendButtonAction } from './composer-primary-action';
import { ComposerAttachmentOrCancel } from './composer-queue-cancel';
import type {
  ToolbarLayout,
  LeftControlsLayout,
  AgentControlLayout,
  PhoneStatusLayout,
  RightControlsLayout,
  ConfigurationActionsLayout,
  SendLayout,
} from './composer-toolbar-types';
import { usesPhoneComposer } from './phone-composer';

/*
 * Attach and Send keep theirs, so a fixed glyph is never squeezed out of its box and painted over the pill
 * beside it. The two pills keep theirs next: the row wraps to a second line before either is narrowed, which
 * is what the largest Dynamic Type sizes need. Only once a whole line is too narrow does a pill truncate.
 */
const toolbarClassName =
  'pointer-events-box-none shrink-0 flex-row flex-wrap items-center justify-end gap-x-2 gap-y-1.5 pl-2 pr-2.5 wide:px-4.75 pb-2.5';

export function ComposerToolbar(layout: ToolbarLayout): React.JSX.Element {
  return (
    <View className={toolbarClassName}>
      <ComposerLeftControls {...layout} />
      <ComposerRightControls {...layout} />
    </View>
  );
}

/*
 * `grow`, not `flex-1`: a zero basis would make the group's width count for nothing when the row decides
 * where to break, and the pills inside it would be crushed instead of moved to their own line.
 */
const leftControlsClassName = (inactive: boolean, inset: boolean): string =>
  cn(
    'min-w-0 max-w-full grow flex-row items-center',
    inset ? 'gap-2' : 'gap-1',
    inactive ? 'pointer-events-none' : 'pointer-events-box-none',
  );

function ComposerLeftControls(layout: LeftControlsLayout): React.JSX.Element {
  return (
    <View
      className={leftControlsClassName(
        layout.configurationInactive,
        usesPhoneComposer(layout.wide),
      )}
    >
      <View className="shrink-0">
        <ComposerAttachmentOrCancel {...layout} />
      </View>
      <ComposerAgentControl {...layout} />
      <ComposerPhoneStatus {...layout} />
    </View>
  );
}

function ComposerAgentControl({
  props,
  configurationInactive,
  wide,
}: AgentControlLayout): React.JSX.Element | null {
  return props.configuration ? (
    <ComposerAgentModelControl
      configuration={props.configuration}
      disabled={configurationInactive}
      context={wide ? undefined : props.status?.context}
    />
  ) : null;
}

function ComposerPhoneStatus({
  props,
  wide,
  inactive,
}: PhoneStatusLayout): React.JSX.Element | null {
  if (wide || props.configuration || !props.status) return null;

  return <ComposerStatusControls status={props.status} disabled={inactive} />;
}

function ComposerRightControls(layout: RightControlsLayout): React.JSX.Element {
  return (
    <View className="pointer-events-box-none max-w-full shrink-0 flex-row items-center gap-2.5">
      <ComposerConfigurationActions {...layout} />
      {Platform.OS === 'web' && edgeOf(layout.props)}
      <ComposerMuteButtons
        conversation={layout.props.conversation}
        wide={layout.wide}
      />
      <View className="shrink-0">
        <ComposerSendButton {...layout} />
      </View>
    </View>
  );
}

function ComposerConfigurationActions(
  layout: ConfigurationActionsLayout,
): React.JSX.Element | null {
  if (!layout.props.configuration) return null;

  if (usesPhoneComposer(layout.wide) && !layout.props.queueEdit) return null;

  const controls = {
    configuration: layout.props.configuration,
    disabled: layout.inactive,
  };

  return <ComposerModeControl {...controls} />;
}

// The primary slot: Send, Stop, the voice button or End, or, with the call in another Session, the pointer to it.
function ComposerSendButton(layout: SendLayout): React.JSX.Element {
  return layout.callPointer ? (
    <ComposerCallPointer
      elsewhere={layout.callPointer}
      inset={usesPhoneComposer(layout.wide)}
    />
  ) : (
    <PrimaryButton {...layout} />
  );
}

function PrimaryButton(layout: SendLayout): React.JSX.Element {
  const phone =
    usesPhoneComposer(layout.wide) ||
    (!layout.wide && Platform.OS === 'android');

  return (
    <View>
      {phone ? (
        <IconButton {...sendButtonProps(layout, true)} />
      ) : (
        <FadingButton {...layout} />
      )}
    </View>
  );
}

function FadingButton(layout: SendLayout): React.JSX.Element {
  const fade = useCallGlyphFade(layout.sendState);
  const [source, setSource] = useState<DOMRectReadOnly>();
  const host = useRef<React.ComponentRef<typeof View>>(null);
  const button = sendButtonProps(layout, false);

  const start = (): void => {
    if (host.current instanceof Element) {
      setSource(host.current.getBoundingClientRect());
    }

    button.onPress?.();
  };

  return (
    <Animated.View ref={host} style={fade}>
      <IconButton
        {...button}
        onPress={
          web && layout.sendState === 'conversation' ? start : button.onPress
        }
      />
      {source && (
        <ConversationStartWave
          source={source}
          onFinish={() => setSource(undefined)}
        />
      )}
    </Animated.View>
  );
}

function sendButtonProps(
  layout: SendLayout,
  phone: boolean,
): React.ComponentProps<typeof IconButton> {
  return {
    ...sendButtonAction(layout, phone),
    ...filledSendProps,
    // Start and End are see-through glass like the mic and speaker beside them, not a solid white circle.
    ...(web && callGlass(layout.sendState) && callEndProps),
    inset: usesPhoneComposer(layout.wide),
    'aria-busy': busy(layout.sendState),
  };
}

// Sending, and a call connecting, both answer with a busy button.
const busy = (state: SendLayout['sendState']): boolean =>
  state === 'sending' || state === 'connecting';

const inCall = (state: SendLayout['sendState']): boolean =>
  state === 'end' || state === 'connecting';

const web = Platform.OS === 'web';

const callGlass = (state: SendLayout['sendState']): boolean =>
  inCall(state) || state === 'conversation';

const callEndProps = { variant: 'secondary', glass: true } as const;

const filledSendProps = {
  variant: 'primary',
  size: 'sm',
  control: true,
} as const;
