import {
  Group,
  NavigationDestination,
  NavigationStack,
  useNativeState,
} from '@expo/ui/swift-ui';
import {
  type ModifierConfig,
  background,
  containerBackground,
  navigationBarTitleDisplayMode,
  navigationTitle,
  searchable,
} from '@expo/ui/swift-ui/modifiers';
import { useEffect, useState, type ReactElement } from 'react';
import { hasLiquidGlass } from '#kit/native-header';
import { useNativeTheme } from '#kit/native-theme';
import type { OnHeaderClaim } from '#kit/sheet-header-claim';
import { SheetContent } from './sheet-content.ios';
import { isDismissible } from './sheet-dismissible';
import type { SheetProps, SheetScreenSearch } from './sheet-props';
import { SheetScreenToolbar } from './sheet-screen-toolbar.ios';
import {
  type SheetScreenEntry,
  type SheetStack,
  useSheetOpened,
} from './sheet-screens';
import { sheetDetents } from './sheet-state';

// A popover sizes to its pages, so they match their content at the popover's width.
type ScreensProps = SheetProps & { stack: SheetStack; popoverWidth?: number };

// The sheet's pages: a NavigationStack that pushes with the system slide and titles each page inline.
export function SheetScreens(props: ScreensProps): ReactElement {
  useSheetOpened(props.stack);

  const [root, ...pushed] = props.stack.pages;

  if (!root) return <SingleScreen {...props} />;

  return (
    <NavigationStack path={props.stack.path} onPathChange={props.stack.setPath}>
      <StackScreen
        {...props}
        page={root}
        onClose={
          isDismissible(props.dismissible)
            ? props.stack.navigation.close
            : undefined
        }
      />
      {pushed.map((page) => pushedScreen(props, page))}
    </NavigationStack>
  );
}

const pushedScreen = (
  props: ScreensProps,
  page: SheetScreenEntry,
): ReactElement => (
  <NavigationDestination key={page.name} value={page.name}>
    <StackScreen {...props} page={page} />
  </NavigationDestination>
);

/*
 * A page fills a sheet presented at detents, and is as tall as itself in one that fits its content.
 * The detents read here are the ones the sheet is presented at, which a paged sheet is given without
 * naming them: a page sized to itself inside a shorter sheet is cut off at the sheet's edge.
 */
function SingleScreen(props: ScreensProps): ReactElement {
  const detents = sheetDetents({
    detents: props.detents,
    paged: props.stack.pages.length > 0,
  });

  return (
    <SheetContent
      {...props}
      fill={detents !== undefined && !props.popoverWidth}
      width={props.popoverWidth}
    >
      {props.children}
    </SheetContent>
  );
}

type ScreenProps = ScreensProps & {
  page: SheetScreenEntry;
  // Given to the root page alone, which has no page below it to go back to.
  onClose?: () => void;
};

function StackScreen(props: ScreenProps): ReactElement {
  return (
    <SheetScreenToolbar page={props.page} onClose={props.onClose}>
      <ScreenBody {...props} />
    </SheetScreenToolbar>
  );
}

const canFloatHeader = ({ popoverWidth, page }: ScreenProps): boolean =>
  hasLiquidGlass && popoverWidth === undefined && !page.keepsHeaderInset;

/*
 * Content runs under the glass header only where it scrolls clear of it. The sheet's own scroller does; a page
 * that scrolls itself keeps below the header unless a scroller at its top claims it (ADR-0078).
 */
interface ContentHeader {
  underHeader: boolean;
  onHeaderClaim?: OnHeaderClaim;
}

function useFloatsHeader(
  props: ScreenProps,
  contentScrolls: boolean | undefined,
): ContentHeader {
  const [claimed, setClaimed] = useState(false);

  if (!canFloatHeader(props)) return { underHeader: false };

  if (!contentScrolls) return { underHeader: true };

  return { underHeader: claimed, onHeaderClaim: setClaimed };
}

function ScreenBody(props: ScreenProps): ReactElement {
  const contentScrolls = props.page.contentScrolls ?? props.contentScrolls;
  const header = useFloatsHeader(props, contentScrolls);

  return (
    <Group modifiers={useScreenModifiers(props.page)}>
      <SheetContent
        {...props}
        {...header}
        contentScrolls={contentScrolls}
        fill={!props.popoverWidth}
        width={props.popoverWidth}
      >
        {props.page.content}
      </SheetContent>
    </Group>
  );
}

function useScreenModifiers(page: SheetScreenEntry): ModifierConfig[] {
  const { content } = useNativeTheme().colors;
  const search = useSheetSearch(page.search);

  return [
    ...(content
      ? [background(content), containerBackground(content, 'navigation')]
      : []),
    ...titleModifiers(page.title),
    ...search,
  ];
}

function useSheetSearch(
  search: SheetScreenSearch | undefined,
): ModifierConfig[] {
  const value = search?.value ?? '';
  const text = useNativeState(value);

  useEffect(() => {
    if (text.get() !== value) text.set(value);
  }, [text, value]);

  if (!search) return [];

  return [
    searchable(text, {
      prompt: search.label,
      placement: hasLiquidGlass ? 'toolbar' : 'navigationBarDrawer',
      onChange: search.onChangeText,
    }),
  ];
}

function titleModifiers(title: string | undefined): ModifierConfig[] {
  return title
    ? [navigationTitle(title), navigationBarTitleDisplayMode('inline')]
    : [];
}
