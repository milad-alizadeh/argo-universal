import { Button } from '@repo/kit/primitives/actions/button';
import { IconButton } from '@repo/kit/primitives/actions/icon-button';
import { Text } from '@repo/kit/primitives/content/text';
import {
  Sheet,
  type SheetDetent,
  type SheetProps,
} from '@repo/kit/primitives/overlays/sheet';
import { SizeClass } from '@repo/kit/size-class/size-class';
import type * as React from 'react';
import { View } from 'react-native';
import { AgentLoginTerminal } from '#features/agents';
import type { TerminalSignInProps } from '../../types/session-callout';

export type { TerminalSignInProps } from '../../types/session-callout';

// A terminal sign-in method runs the Agent's login command on the Server: a panel under the Composer on a wide window, a sheet on a phone.
export function TerminalSignIn(props: TerminalSignInProps): React.JSX.Element {
  return (
    <SizeClass
      compact={<TerminalSheet {...props} />}
      wide={<TerminalPanel {...props} />}
    />
  );
}

const largeDetent: SheetDetent[] = ['large'];

const closedBy =
  (onClose: () => void) =>
  (open: boolean): void => {
    if (!open) onClose();
  };

const sheetProps = (
  props: TerminalSignInProps,
): Omit<SheetProps, 'children'> => ({
  open: true,
  onOpenChange: closedBy(props.onClose),
  label: props.title,
  detents: largeDetent,
});

function TerminalSheet(props: TerminalSignInProps): React.JSX.Element {
  return (
    <Sheet {...sheetProps(props)}>
      <Sheet.Screen name="terminal" title={props.title}>
        <View className="gap-3 px-4">
          <OpenPageButton onOpenPage={props.onOpenPage} />
          <AgentLoginTerminal {...props.terminal} enabled />
        </View>
      </Sheet.Screen>
    </Sheet>
  );
}

function TerminalPanel(props: TerminalSignInProps): React.JSX.Element {
  return (
    <View className="w-full gap-2 bg-card px-4 pt-2 pb-4">
      <TerminalPanelHeader {...props} />
      <OpenPageButton onOpenPage={props.onOpenPage} />
      <AgentLoginTerminal {...props.terminal} enabled />
    </View>
  );
}

function TerminalPanelHeader(props: TerminalSignInProps): React.JSX.Element {
  return (
    <View className="flex-row items-center justify-between gap-2">
      <Text role="heading" accessibilityRole="heading" aria-level={2}>
        {props.title}
      </Text>
      <CloseButton onClose={props.onClose} />
    </View>
  );
}

function CloseButton({
  onClose,
}: Pick<TerminalSignInProps, 'onClose'>): React.JSX.Element {
  return (
    <IconButton
      icon="close"
      variant="ghost"
      size="sm"
      accessibilityLabel="Close"
      onPress={onClose}
    />
  );
}

// The page the sign-in printed opens on this Device, wherever the Server is: the person signs in there and types any code back into the terminal.
function OpenPageButton({
  onOpenPage,
}: Pick<TerminalSignInProps, 'onOpenPage'>): React.JSX.Element | null {
  if (!onOpenPage) return null;

  return (
    <Button
      label="Open sign-in page"
      variant="primary"
      fullWidth="narrow"
      onPress={onOpenPage}
    />
  );
}
