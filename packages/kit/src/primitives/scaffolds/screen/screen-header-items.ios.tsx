// iOS draws the Screen's Actions as UIKit bar items and its search as the stock search bar.
import { Stack } from 'expo-router';
import { type ReactElement, use } from 'react';
import { useWindowDimensions } from 'react-native';
import { useNativeTheme } from '#kit/native-theme';
import { iconSymbols } from '#kit/symbols/icon-names';
import type { ActionGroup, ScreenHeader } from '#primitives/actions/action';
import { ScreenInlineTitleContext } from './screen-inline-title-context';
import { useScreenMenu } from './screen-menu-context';
import { toolbarOptionsButton } from './screen-options-item.ios';
import type { PageOptions, ScreenHeaderInput } from './screen-props';
import { ScreenSearchBar } from './screen-search-bar.ios';
import { TitleMenu } from './screen-title-menu';
import { toolbarTitleWidth, trailingItemCount } from './screen-title-width';
import {
  overflowMenu,
  toolbarButton,
  toolbarEntry,
} from './screen-toolbar-items.ios';

export const screenTitleOptions = {
  headerTitleAlign: 'center',
  headerLargeTitleEnabled: false,
} as const;

// A selecting List's header replaces the whole stack header, so none of these items are drawn meanwhile.
export function ScreenHeaderItems(
  props: ScreenHeaderInput,
): ReactElement | null {
  const header = props.headers.native;

  if (header.selecting) return null;

  return (
    <>
      <TitleItem
        title={props.title}
        groups={props.titleGroups}
        trailing={trailingItemCount('ios', header, props.pageOptions)}
      />
      <MenuItem />
      <HeaderItems header={header} options={props.pageOptions} />
      {props.search ? <ScreenSearchBar {...props} /> : null}
    </>
  );
}

type TitleProps = { title?: string; groups: ActionGroup[]; trailing: number };

type TitleDrawing = (() => ReactElement) | undefined;

// A title with a menu is the menu's button; with none, the bar draws its own title, so a menu set before goes.
function titleDrawing(props: TitleProps): TitleDrawing {
  if (!props.title || !props.groups.length) return undefined;

  // The stack calls this as a function inside its own header render, so hooks belong to a component it returns.
  return () => <TitleMenuDrawing {...props} />;
}

function TitleMenuDrawing({
  title,
  groups,
  trailing,
}: TitleProps): ReactElement {
  const { width } = useWindowDimensions();

  // Match the inline UIKit title and keep enlarged text within the toolbar.
  return (
    <TitleMenu
      title={title ?? ''}
      level={1}
      groups={groups}
      inlineToolbar
      maxWidth={toolbarTitleWidth('ios', width, trailing)}
    />
  );
}

/*
 * Every draw sets the title's options, since a navigator keeps what an earlier draw set: a title with a menu draws in
 * the bar's title place as the menu's button, inline, as a large title is UIKit's own text and could not open it; a
 * narrow root without one, which ☰ opens from, has the system's large title, and pushed pages keep the inline one.
 * A root that heads its content with a bar of its own keeps the inline title too, since a large title grows and shrinks
 * with the scroll and would draw over that bar.
 */
function TitleItem(props: TitleProps): ReactElement {
  const headerTitle = titleDrawing(props);
  const root = useScreenMenu() !== null;
  const inline = use(ScreenInlineTitleContext);

  return (
    <Stack.Screen
      options={{
        headerTitle,
        headerLargeTitleEnabled: root && !inline && headerTitle === undefined,
      }}
    />
  );
}

// A narrow root leads with ☰ as a stock bar button item, which the system places like the back chevron, with the stock badge.
function MenuItem(): ReactElement | null {
  const menu = useScreenMenu();

  if (!menu) return null;

  return (
    <Stack.Toolbar placement="left">
      <Stack.Toolbar.Button
        icon={iconSymbols.menu.sf}
        accessibilityLabel="Open navigation"
        onPress={menu.onOpen}
      >
        {menu.badge ? <Stack.Toolbar.Badge /> : null}
      </Stack.Toolbar.Button>
    </Stack.Toolbar>
  );
}

// The primary Action sits top right on every iPhone and iPad, wherever the search bar is; the page's Options come first.
type HeaderItemsProps = { header: ScreenHeader; options: PageOptions | null };

function HeaderItems({ header, options }: HeaderItemsProps): ReactElement {
  const dotColor = useNativeTheme().colors.primary;

  return (
    <Stack.Toolbar placement="right">
      {options ? toolbarOptionsButton(options, dotColor) : null}
      {header.direct.map(toolbarEntry(dotColor))}
      {overflowMenu(header.overflow, header.label)}
      {selectItem(header.select)}
      {primaryItem(header.primary)}
    </Stack.Toolbar>
  );
}

function primaryItem(primary: ScreenHeader['primary']): ReactElement | null {
  return primary ? toolbarButton({ ...primary, id: 'primary' }) : null;
}

// Select is a stock bar button of its own: the stack sizes it, and it ends the bar's items before the primary Action.
function selectItem(select: ScreenHeader['select']): ReactElement | null {
  if (!select) return null;

  return toolbarButton({ id: 'select', label: 'Select', onPress: select });
}
