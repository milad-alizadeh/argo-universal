import { Column, Text, TextButton, TopAppBar } from '@expo/ui/jetpack-compose';
import { padding } from '@expo/ui/jetpack-compose/modifiers';
import type { ReactElement } from 'react';
import { useNativeTheme } from '#kit/native-theme';
import { HeaderIconButton } from '#primitives/native/header-icon-button';
import { Host } from '#primitives/native/host';
import { useMaterialPalette } from '#primitives/native/material-palette';
import type { SheetScreenAction } from './sheet-props';
import { drawnAsIcon, type TitleRowProps } from './sheet-title-row-props';

/*
 * A sheet page's header is the page header Android draws on a stack: Material's top app bar with its title at the
 * start, Back as the stock arrow and the page's action as the toolbar's icon button (owner, 2026-10-24). The sheet
 * is the bar's background, and the bar sits under the sheet's handle rather than the status bar.
 */
export function SheetTitleRow(props: TitleRowProps): ReactElement {
  return (
    <Host matchContents={{ vertical: true }}>
      <TopAppBar windowInsets={{}} colors={barColors}>
        {props.backLabel && (
          <TopAppBar.NavigationIcon>
            <HeaderIconButton
              icon="arrow-left"
              label={props.backLabel}
              onPress={props.onBack}
            />
          </TopAppBar.NavigationIcon>
        )}
        <TopAppBar.Title>
          <Title
            title={props.title}
            subtitle={props.subtitle}
            backLabel={props.backLabel}
          />
        </TopAppBar.Title>
        <TopAppBar.Actions>
          {trailing(props.action)}
          <CloseAction label={props.closeLabel} onClose={props.onClose} />
        </TopAppBar.Actions>
      </TopAppBar>
    </Host>
  );
}

const barColors = { containerColor: 'transparent' };

/*
 * The stack's toolbar starts its title at the 72dp keyline, where Material's bar starts it right after Back at 56dp; the
 * title steps the other 16 in. The buttons already sit where the toolbar's do.
 */
const titleStep = 16;

const stackTitleKeyline = [padding(titleStep, 0, 0, 0)];

// A subtitle sits under the title in the bar's supporting style, as Material's two-line top app bar sets it.
function Title(
  props: Pick<TitleRowProps, 'title' | 'subtitle' | 'backLabel'>,
): ReactElement {
  const modifiers = props.backLabel ? stackTitleKeyline : undefined;

  const title = (
    <Text
      style={{ typography: 'titleLarge' }}
      maxLines={1}
      overflow="ellipsis"
      modifiers={props.subtitle ? undefined : modifiers}
    >
      {props.title}
    </Text>
  );

  if (!props.subtitle) return title;

  return (
    <Column modifiers={modifiers}>
      {title}
      <Subtitle text={props.subtitle} />
    </Column>
  );
}

function Subtitle({ text }: { text: string }): ReactElement {
  const { colors } = useNativeTheme();

  return (
    <Text
      style={{ typography: 'bodyMedium' }}
      color={colors.mutedForeground}
      maxLines={1}
      overflow="ellipsis"
    >
      {text}
    </Text>
  );
}

function CloseAction({
  label,
  onClose,
}: {
  label?: string;
  onClose?: () => void;
}): ReactElement | null {
  if (!onClose) return null;

  return label ? (
    <TextAction label={label} onPress={onClose} />
  ) : (
    <HeaderIconButton icon="close" label="Close" onPress={onClose} />
  );
}

// An icon action is the toolbar's icon button; a destructive one keeps its label, as the header has no red icon.
function trailing(action: SheetScreenAction | undefined): ReactElement | null {
  if (!action) return null;

  return drawnAsIcon(action) ? (
    <HeaderIconButton
      icon={action.icon}
      label={action.label}
      onPress={action.onPress}
    />
  ) : (
    <TextAction {...action} />
  );
}

function TextAction(action: SheetScreenAction): ReactElement {
  const palette = useMaterialPalette();

  const colors = action.destructive
    ? palette.dialogDangerColors
    : palette.dialogAnswerColors;

  return (
    <TextButton onClick={action.onPress} colors={colors}>
      <Text>{action.label}</Text>
    </TextButton>
  );
}
