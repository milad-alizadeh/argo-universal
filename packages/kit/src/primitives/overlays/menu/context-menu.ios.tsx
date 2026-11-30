import { ContextMenu as SwiftContextMenu, RNHostView } from '@expo/ui/swift-ui';
import { type Href, Link } from 'expo-router';
import { useState, type ComponentType, type ReactElement } from 'react';
import { View, type ViewProps } from 'react-native';
import { Host } from '#primitives/native/host';
import { contextMenuSections } from './context-menu-native-items';
import type { ContextMenuProps, SpokenElement } from './context-menu-props';
import { swiftMenuSections } from './context-menu-swift-items.ios';
import {
  nativeSectionKey,
  type NativeMenuItem,
  type NativeMenuSection,
} from './menu-native-items';
import { menuSymbol } from './menu-view-actions.ios';

/*
 * The system context menu on a long press, with its haptic. With a page to preview, expo-router's Link draws it:
 * Link.Trigger, Link.Preview with no children (the `href` page) and Link.Menu. Without one, Expo UI's MenuView
 * `shouldOpenOnLongPress` (a SwiftUI contextMenu) lifts the element itself, or UIKit's menu does for an element that
 * keeps its own layout.
 */
export function ContextMenu(props: ContextMenuProps): ReactElement {
  if (props.preview) return <PreviewMenu {...props} href={props.preview} />;

  return props.ownLayout ? <ElementMenu {...props} /> : <LiftMenu {...props} />;
}

// The Link of an ElementMenu opens nothing, so its `href` is never followed.
const nowhere: Href = '/';

/*
 * UIKit's context menu on the element itself: expo-router's Link with a Link.Menu and no Link.Preview, so the element
 * lifts as it does in a LiftMenu and nothing opens a page. `asChild` hands the Link's press to a View, which takes
 * none, and only a preview's tap follows `href`.
 *
 * The element is an ordinary React Native child here, laid out in the commit that draws it. A LiftMenu's SwiftUI Host
 * reports its element's size back to React Native a layout or two later, and a recycled list places its next rows
 * against the size it measured first (#2769).
 */
function ElementMenu(props: ContextMenuProps): ReactElement {
  return (
    <Link href={nowhere} asChild>
      <Link.Trigger>
        <View>{props.children}</View>
      </Link.Trigger>
      {linkMenu(props)}
    </Link>
  );
}

/*
 * Expo UI's ContextMenu around the element, hosted as MenuView `shouldOpenOnLongPress` hosts it but matching only the
 * element's height at the outer Host. Take the trigger width from its React Native parent to keep SwiftUI's
 * proposed width from sending the row's trailing controls past the edge of a nested sheet.
 *
 * On a movable row, SwiftUI's .contextMenu takes the touch from the row's Pan once it opens, and Expo UI exposes no
 * draggable or onOpenMenu on iOS, so a row drags only when the finger moves before the menu opens; dragging on from
 * an open menu, as on Android, waits on upstream.
 */
function LiftMenu(props: ContextMenuProps): ReactElement {
  const [width, setWidth] = useState(0);

  return (
    <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      <LiftMenuHost {...props} width={width} />
    </View>
  );
}

type LiftMenuProps = ContextMenuProps & { width: number };

function LiftMenuHost(props: LiftMenuProps): ReactElement {
  return (
    <Host matchContents={heightOnly} ignoreSafeArea="all">
      <SwiftContextMenu>
        <SwiftContextMenu.Trigger>
          {hosted(props.children, props.width)}
        </SwiftContextMenu.Trigger>
        <SwiftContextMenu.Items>
          {swiftMenuSections(contextMenuSections(props))}
        </SwiftContextMenu.Items>
      </SwiftContextMenu>
    </Host>
  );
}

const hosted = (element: ReactElement, width: number): ReactElement => (
  <RNHostView matchContents>
    <View style={{ width }}>{element}</View>
  </RNHostView>
);

const heightOnly = { vertical: true };

type PreviewMenuProps = ContextMenuProps & { href: Href };

/*
 * A card of the page's latest content, as tall as Tailwind's h-56. `height` is only the preview's preferred size: the
 * page lays out before iOS sizes it, so min and max hold the page to it from its first layout, or a list grows to its
 * full content and opens at its top.
 */
const previewHeight = 224;

const previewSize = {
  height: previewHeight,
  minHeight: previewHeight,
  maxHeight: previewHeight,
};

/*
 * Link `asChild` hands its press to the View, which takes none: a tap reaches the element's own press, so the element
 * keeps its navigation; only a tap on the preview opens `href`. The root Link.Menu's `title` heads the menu, and each
 * group is an `inline` Link.Menu, which the system parts with a separator.
 *
 * Link.Trigger's native view exposes none of the element's accessibility to iOS, so a View around the Link is the
 * one element VoiceOver and XCUITest read, as `spoken` says the element reads: its name, role, hint and state, so an
 * open Session's row still reads as selected. A double tap presses the element's centre.
 */
function PreviewMenu(props: PreviewMenuProps): ReactElement {
  return (
    <View accessible {...spokenProps(props.spoken)}>
      <Link href={props.href} asChild>
        <Link.Trigger>
          <View>{props.children}</View>
        </Link.Trigger>
        <Link.Preview style={previewSize} />
        {linkMenu(props)}
      </Link>
    </View>
  );
}

const spokenProps = (spoken: SpokenElement = {}): ViewProps => ({
  role: spoken.role ?? 'button',
  accessibilityLabel: spoken.label,
  accessibilityHint: spoken.hint,
  accessibilityState: spoken.state,
});

// A Link reads its menu from its own children, so this builds the element rather than a component. The root Link.Menu's `title` heads the menu.
const linkMenu = (props: ContextMenuProps): ReactElement => (
  <Link.Menu title={props.title}>
    {contextMenuSections(props).map(previewMenuGroup)}
  </Link.Menu>
);

// Link.Menu keeps only Link.Menu and Link.MenuAction elements among its children, so these build elements rather than components.
const previewMenuGroup = (section: NativeMenuSection): ReactElement => (
  <Link.Menu key={nativeSectionKey(section)} inline>
    {section.items.map(previewMenuAction)}
  </Link.Menu>
);

// Link.MenuAction: its children are the title, `icon` an SF Symbol, and `disabled` greys it.
const previewMenuAction = (item: NativeMenuItem): ReactElement => (
  <Link.MenuAction
    key={item.id}
    icon={menuSymbol(item.icon)}
    disabled={item.disabled}
    isOn={item.checked}
    subtitle={item.subtitle}
    destructive={item.tone === 'danger'}
    onPress={item.choose}
  >
    {item.title}
  </Link.MenuAction>
);

ContextMenu satisfies ComponentType<ContextMenuProps>;
