import { Button, Text, Toolbar, ToolbarItem, VStack } from '@expo/ui/swift-ui';
import {
  type ModifierConfig,
  accessibilityAddTraits,
  accessibilityElement,
  font,
  foregroundStyle,
  lineLimit,
  tint,
} from '@expo/ui/swift-ui/modifiers';
import type { ReactElement } from 'react';
import { useNativeTheme } from '#kit/native-theme';
import { nativeIconName } from '../../../symbols/native-icon-name';
import type { SheetScreenAction } from './sheet-props';
import type { SheetScreenEntry } from './sheet-screens';

type ToolbarProps = {
  page: SheetScreenEntry;
  /*
   * The root page dismisses the sheet. Pushed pages use the system Back button.
   */
  onClose?: () => void;
  children: ReactElement;
};

/*
 * SwiftUI draws the inline title and Back, with Close and the page action in the trailing toolbar.
 */
export function SheetScreenToolbar(props: ToolbarProps): ReactElement {
  const items = toolbarItems(props);

  if (items.length === 0) return props.children;

  return (
    <Toolbar>
      {props.children}
      <Toolbar.Content>{items}</Toolbar.Content>
    </Toolbar>
  );
}

function toolbarItems(props: ToolbarProps): ReactElement[] {
  const { action } = props.page;

  return [
    ...(props.page.title && props.page.subtitle
      ? [
          <TitleItem
            key="title"
            title={props.page.title}
            subtitle={props.page.subtitle}
          />,
        ]
      : []),
    ...(action ? [<ScreenAction key="action" action={action} />] : []),
    ...(props.onClose
      ? [
          <CloseItem
            key="close"
            label={props.page.closeLabel}
            onClose={props.onClose}
          />,
        ]
      : []),
    ...(action ? [<ScreenAction key="action" action={action} />] : []),
  ];
}

/*
 * SwiftUI exposes no navigationSubtitle here, so a page with a subtitle draws its inline title in the principal
 * slot: the title in the bar's headline style with the subtitle below it, as Mail and Messages stack theirs. The
 * page keeps its navigationTitle, which still names it to Back on the page above.
 */
function TitleItem(props: { title: string; subtitle: string }): ReactElement {
  return (
    <ToolbarItem placement="principal">
      <VStack
        spacing={0}
        modifiers={[
          accessibilityElement('combine'),
          accessibilityAddTraits(['isHeader']),
        ]}
      >
        <Text modifiers={[font({ textStyle: 'headline' }), lineLimit(1)]}>
          {props.title}
        </Text>
        <Text
          modifiers={[
            font({ textStyle: 'caption' }),
            foregroundStyle('secondary'),
            lineLimit(1),
          ]}
        >
          {props.subtitle}
        </Text>
      </VStack>
    </ToolbarItem>
  );
}

/*
 * SwiftUI's own close button (Button/index.d.ts, role `close`): given no label the system draws it as the
 * xmark, the glyph every other sheet on the platform is dismissed by.
 */
function CloseItem({
  label,
  onClose,
}: {
  label?: string;
  onClose: () => void;
}): ReactElement {
  return (
    <ToolbarItem placement="topBarTrailing">
      <Button
        role={label ? undefined : 'close'}
        label={label}
        onPress={onClose}
      />
    </ToolbarItem>
  );
}

// A destructive action takes the danger token, as a danger Button does.
function ScreenAction({ action }: { action: SheetScreenAction }): ReactElement {
  const { colors } = useNativeTheme();

  return (
    <ToolbarItem placement="topBarTrailing">
      <Button
        label={action.label}
        systemImage={actionSymbol(action)}
        onPress={action.onPress}
        modifiers={actionModifiers(
          action.destructive ? colors.danger : undefined,
        )}
      />
    </ToolbarItem>
  );
}

// An icon action shows only its symbol in the toolbar, as SwiftUI's toolbar draws a labelled Button.
function actionSymbol(action: SheetScreenAction): SfSymbol | undefined {
  const name = action.icon ? nativeIconName(action.icon) : undefined;

  return typeof name === 'string' ? name : undefined;
}

type SfSymbol = NonNullable<React.ComponentProps<typeof Button>['systemImage']>;

function actionModifiers(color: string | undefined): ModifierConfig[] {
  return color ? [tint(color)] : [];
}
