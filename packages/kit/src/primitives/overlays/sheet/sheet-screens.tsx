import {
  Children,
  createContext,
  useContext,
  useEffect,
  useMemo,
  type Dispatch,
  type ReactElement,
  type ReactNode,
  type SetStateAction,
} from 'react';
import { View } from 'react-native';
import { isKitElement } from '../../../typed-children';
import { kitDrawingWrapper, wrapKitDrawing } from '../../../wrapped-component';
import { ListItem } from '../../lists/list-item/list-item';
import {
  pushDestination,
  registerDestination,
  updateDestination,
  useScreenExits,
} from './sheet-destinations';
import { usePresentation, type Presentation } from './sheet-presentation';
import type {
  SheetLinkProps,
  SheetNavigation,
  SheetScreenAction,
  SheetScreenProps,
  SheetScreenSearch,
  SheetProps,
} from './sheet-props';
import {
  pagesFromFirst,
  popScreen,
  useLatest,
  type SheetReports,
} from './sheet-state';

// Marks one page of a sheet; each platform's stack draws it.
export function SheetScreen(props: SheetScreenProps): ReactNode {
  return props.children;
}

export interface SheetScreenEntry {
  closeLabel?: string;
  search?: SheetScreenSearch;
  name: string;
  title?: string;
  subtitle?: string;
  action?: SheetScreenAction;
  placeholder?: ReactNode;
  content: ReactNode;
  contentScrolls?: boolean;
  keepsHeaderInset?: boolean;
  onExit?: () => void;
  // Drawn from the moment the sheet opens, so pushing it moves a page that is already there.
  standby?: boolean;
}

// The sheet's Sheet.Screen children, the first one its root, so a sheet of one Sheet.Screen has one page, which carries the title the stack draws.
export function sheetScreens(children: ReactNode): SheetScreenEntry[] {
  return Children.toArray(children)
    .filter(isScreen)
    .map((page) => ({
      name: page.props.name,
      title: page.props.title,
      subtitle: page.props.subtitle,
      closeLabel: page.props.closeLabel,
      action: page.props.action,
      search: page.props.search,
      keepsHeaderInset: page.props.keepsHeaderInset,
      placeholder: page.props.placeholder,
      onExit: page.props.onExit,
      content: pageContent(page),
    }));
}

function pageContent(page: ReactElement<SheetScreenProps>): ReactNode {
  const wrap = kitDrawingWrapper(page);

  return wrap
    ? wrapKitDrawing(
        wrap,
        <View className="min-h-0 grow">{page.props.children}</View>,
      )
    : page.props.children;
}

function isScreen(child: ReactNode): child is ReactElement<SheetScreenProps> {
  return isKitElement<SheetScreenProps>(child, SheetScreen);
}

const SheetContext = createContext<SheetNavigation | undefined>(undefined);

export const SheetNavigationProvider = SheetContext.Provider;

// The pages of the sheet the caller sits in, so a choice can go back once it is made.
export function useSheet(): SheetNavigation {
  const navigation = useOptionalSheet();

  if (!navigation) throw new Error('useSheet must be called inside a Sheet');

  return navigation;
}

// Fields use their containing Sheet when present, otherwise they own a standalone presentation.
export function useOptionalSheet(): SheetNavigation | undefined {
  return useContext(SheetContext);
}

export function SheetLink(props: SheetLinkProps): ReactElement {
  const sheet = useSheet();

  return (
    <ListItem
      disclosure
      title={props.label}
      value={props.value}
      leading={props.valueLeading}

      accessibilityRole="button"
      onPress={() => sheet.push(props.to)}
    />
  );
}

export interface SheetStack {
  pages: SheetScreenEntry[];
  // Whether the sheet keeps a common height for its pages, including runtime drills when requested.
  paged: boolean;
  // The pages pushed over the first page, in order.
  path: string[];
  setPath: Dispatch<SetStateAction<string[]>>;
  navigation: SheetNavigation;
  reports: SheetReports;
  // Whether the sheet is still opening: a page pushed until its pages are drawn is the one it opens on.
  opening: boolean;
  opened: () => void;
}

/*
 * Each platform's pages end the opening once they are drawn. Content pushes from its layout effects, which run
 * before this effect in the same commit, so a page its content pushes as the sheet opens is the first page.
 */
export function useSheetOpened(
  stack: Pick<SheetStack, 'opening' | 'opened'>,
): void {
  const { opening, opened } = stack;

  useEffect(() => {
    if (opening) opened();
  }, [opening, opened]);
}

// The pages the person has seen: the one the sheet opened on, when it was pushed, and those pushed over it.
function useVisited({
  path,
  first,
}: Pick<Presentation, 'path' | 'first'>): string[] {
  return useMemo(
    () => (first === undefined ? path : [first, ...path]),
    [path, first],
  );
}

// The root's content stays mounted, unseen and unread, inside the page the sheet opened on in its place.
const carryRoot = (
  opened: SheetScreenEntry,
  root: SheetScreenEntry,
): SheetScreenEntry => ({
  ...opened,
  content: (
    <>
      {opened.content}
      <View className="hidden" aria-hidden>
        {root.content}
      </View>
    </>
  ),
});

export function useSheetStack(props: SheetProps): SheetStack {
  const latest = useLatest(props);
  const presentation = usePresentation(props.open, latest);

  const navigation = useSheetNavigation({
    setPath: presentation.setPath,
    push: presentation.push,
    latest,
    setDestinations: presentation.setDestinations,
  });

  const declared = sheetScreens(props.children);

  const pages = pagesFromFirst(
    [...declared, ...presentation.destinations],
    presentation.first,
    carryRoot,
  );

  useScreenExits(props.open, useVisited(presentation), pages);

  return {
    path: presentation.path,
    setPath: presentation.setPath,
    reports: presentation.reports,
    opening: presentation.opening,
    opened: presentation.opened,
    pages,
    paged: props.keepPageHeight === true || declared.length > 1,
    navigation,
  };
}

type NavigationOwners = {
  setPath: Dispatch<SetStateAction<string[]>>;
  push: (name: string) => void;
  latest: () => SheetProps;
  setDestinations: Dispatch<SetStateAction<SheetScreenEntry[]>>;
};

function useSheetNavigation(owners: NavigationOwners): SheetNavigation {
  const { setPath, push, latest, setDestinations } = owners;

  return useMemo(
    () => navigationFor({ setPath, push, latest, setDestinations }),
    [setPath, push, latest, setDestinations],
  );
}

function navigationFor({
  setPath,
  push,
  latest,
  setDestinations,
}: NavigationOwners): SheetNavigation {
  return {
    push: (page): void => pushDestination(setDestinations, push, page),
    standby: (page): void => registerDestination(setDestinations, page),
    update: (page): void => updateDestination(setDestinations, page),
    back: (): void => setPath(popScreen),
    close: (): void => latest().onOpenChange(false),
  };
}
