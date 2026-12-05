import * as RadixContextMenu from '@radix-ui/react-context-menu';
import { Fragment } from 'react';
import { type ComponentType, type ReactElement, useRef, useState } from 'react';
import { View } from 'react-native';
import { cn } from '#kit/utils';
import { TextClassContext } from '#primitives/content/text';
import { OneOverlay } from '#primitives/overlays/open-state';
import type { ContextMenuItem, ContextMenuProps } from './context-menu-props';
import { MenuActionLabel } from './menu-action-label';
import {
  ChoiceCheck,
  ChoiceGutterContext,
  choiceRole,
  hasChoice,
} from './menu-choice-check';
import { MenuSection } from './menu-section';
import {
  menuContentClassName,
  menuRowClass,
  menuTextClass,
} from './menu-styles';

/*
 * The web's context menu, on Radix Context Menu (`@radix-ui/react-context-menu`): Root, Trigger `asChild`,
 * Portal, Content `loop`/`onCloseAutoFocus`, and Item `onSelect`/`disabled`. A right-click, the
 * context-menu key, Shift+F10 or a long touch opens it at the pointer; it draws the action menu's rows.
 */
export function ContextMenu(props: ContextMenuProps): ReactElement {
  const [open, setOpen] = useState(false);

  return (
    <OneOverlay open={open} onOpenChange={staysOpen}>
      <RadixContextMenu.Root onOpenChange={setOpen}>
        <ContextMenuParts {...props} />
      </RadixContextMenu.Root>
    </OneOverlay>
  );
}

/*
 * Opening the context menu closes the popover or menu open beside it. Radix gives it no `open` to close it by in
 * turn, and it needs none: it takes every press outside it, so nothing else opens while it is open.
 */
const staysOpen = (): void => {};

function ContextMenuParts(props: ContextMenuProps): ReactElement {
  const chosen = useChosenAction();

  return (
    <>
      <ContextMenuTrigger {...props} />
      <RadixContextMenu.Portal>
        <ContextMenuContent
          groups={props.groups}
          groupTitles={props.groupTitles}
          chosen={chosen}
        />
      </RadixContextMenu.Portal>
    </>
  );
}

function ContextMenuTrigger(props: ContextMenuProps): ReactElement {
  return (
    <RadixContextMenu.Trigger asChild>
      {/* Lays out as its child alone, so wrapping a row changes nothing on the page. */}
      <div className="contents" onDoubleClick={props.onDoubleClick}>
        {props.children}
      </div>
    </RadixContextMenu.Trigger>
  );
}

const contentClassName = cn(
  menuContentClassName,
  'min-w-65',
  'web:animate-in web:fade-in-0 web:slide-in-from-top-1 web:max-h-(--radix-context-menu-content-available-height) web:overflow-y-auto web:origin-(--radix-context-menu-content-transform-origin) web:cursor-default',
);

interface ChosenAction {
  choose: (item: ContextMenuItem) => void;
  onCloseAutoFocus: (event: Event) => void;
}

// A chosen action runs once the menu has closed and let go of focus, so a dialog it opens keeps focus in its field.
function useChosenAction(): ChosenAction {
  const pending = useRef<(() => void) | null>(null);

  return {
    choose: (item) => {
      pending.current = item.onPress;
    },
    onCloseAutoFocus: (event) => runChosen(pending, event),
  };
}

// Escape, or a press outside, chooses nothing: focus goes back to the element as Radix returns it.
function runChosen(
  pending: { current: (() => void) | null },
  event: Event,
): void {
  const run = pending.current;

  pending.current = null;

  if (!run) return;
  event.preventDefault();
  run();
}

type ContentProps = Pick<ContextMenuProps, 'groups' | 'groupTitles'> & {
  chosen: ChosenAction;
};

function ContextMenuContent(props: ContentProps): ReactElement {
  return (
    <TextClassContext.Provider value="text-foreground">
      <RadixContextMenu.Content
        loop
        className="z-50"
        onCloseAutoFocus={props.chosen.onCloseAutoFocus}
      >
        <ChoiceGutterContext.Provider value={hasChoice(props.groups.flat())}>
          <View className={contentClassName}>{menuRows(props)}</View>
        </ChoiceGutterContext.Provider>
      </RadixContextMenu.Content>
    </TextClassContext.Provider>
  );
}

// The web draws its groups as one run of rows, with no separator between them.
const menuRows = (props: ContentProps): ReactElement[] =>
  props.groups.map((group, index) => (
    <Fragment key={group.map((item) => item.id ?? item.label).join()}>
      <MenuSection {...groupHeading(props, index)} />
      {group.map((item) => (
        <ContextMenuRow
          key={item.id ?? item.label}
          item={item}
          chosen={props.chosen}
        />
      ))}
    </Fragment>
  ));

type RowProps = { item: ContextMenuItem; chosen: ChosenAction };

function ContextMenuRow({ item, chosen }: RowProps): ReactElement {
  return (
    <TextClassContext.Provider value={menuTextClass(item.tone)}>
      <RadixContextMenu.Item {...itemProps(item, chosen)}>
        <View className={menuRowClass(item.tone)}>
          <ChoiceCheck selected={item.selected} />
          <MenuActionLabel {...item} />
        </View>
      </RadixContextMenu.Item>
    </TextClassContext.Provider>
  );
}

const itemProps = (
  item: ContextMenuItem,
  chosen: ChosenAction,
): RadixContextMenu.ContextMenuItemProps => ({
  asChild: true,
  disabled: item.disabled,
  'aria-label': item.label,
  ...choiceRole(item.selected),
  onSelect: () => chosen.choose(item),
});

ContextMenu satisfies ComponentType<ContextMenuProps>;

function groupHeading(
  props: ContentProps,
  index: number,
): Parameters<typeof MenuSection>[0] {
  return {
    divided: Boolean(props.groupTitles) && index > 0,
    title: props.groupTitles?.[index],
  };
}
